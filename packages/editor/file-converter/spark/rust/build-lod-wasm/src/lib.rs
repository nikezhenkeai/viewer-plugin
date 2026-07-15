use js_sys::{Array, Object, Reflect, Uint8Array};
use serde::Deserialize;
use wasm_bindgen::prelude::*;

use spark_lib::{bhatt_lod, chunk_tree, tiny_lod};
use spark_lib::decoder::{ChunkReceiver, MultiDecoder, SplatGetter};
use spark_lib::gsplat::GsplatArray;
use spark_lib::rad::RadEncoder;
use spark_lib::spz::SpzEncoder;
use spark_lib::tsplat::{Tsplat, TsplatArray, TsplatMut};

fn wasm_log(msg: &str) {
    web_sys::console::log_1(&JsValue::from_str(msg));
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildLodOptions {
    #[serde(default = "default_algorithm")]
    pub algorithm: String,
    #[serde(default = "default_base")]
    pub base: f32,
    #[serde(default = "default_output_format", alias = "output_format")]
    pub output_format: String,
    #[serde(default, alias = "max_sh")]
    pub max_sh: Option<usize>,
    #[serde(default, alias = "skip_validate")]
    pub skip_validate: bool,
    #[serde(default)]
    pub inflate: bool,
    #[serde(default = "default_filename_base", alias = "filename_base")]
    pub filename_base: String,
}

fn default_algorithm() -> String { "quality".to_string() }
fn default_base() -> f32 { 1.75 }
fn default_output_format() -> String { "rad-chunked".to_string() }
fn default_filename_base() -> String { "output".to_string() }

#[wasm_bindgen(start)]
pub fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub fn build_lod(input_bytes: &[u8], input_ext: &str, opts: JsValue) -> Result<JsValue, JsValue> {
    console_error_panic_hook::set_once();
    let options: BuildLodOptions = serde_wasm_bindgen::from_value(opts)
        .map_err(|err| js_error(format!("参数解析失败：{err}")))?;
    let outputs = process_bytes(input_bytes, input_ext, &options)
        .map_err(|err| js_error(err.to_string()))?;
    outputs_to_js(outputs)
}

fn process_bytes(input_bytes: &[u8], input_ext: &str, options: &BuildLodOptions) -> anyhow::Result<Vec<(String, Vec<u8>)>> {
    let ext = input_ext.trim_start_matches('.').to_ascii_lowercase();
    let supported = ["ply", "spz", "splat", "ksplat"];
    if !supported.contains(&ext.as_str()) {
        anyhow::bail!("build-lod WASM 当前支持 .ply / .spz / .splat / .ksplat 输入，收到：{}", input_ext);
    }

    wasm_log(&format!("[build-lod] 解码 .{ext} 输入 ({:.2} MB)...", input_bytes.len() as f64 / 1_048_576.0));
    let filename = format!("input.{ext}");
    let mut decoder = MultiDecoder::new(GsplatArray::new(), None, Some(&filename));
    decoder.push(input_bytes)?;
    decoder.finish()?;
    let mut splats = decoder.into_splats();
    normalize_sh_degree(&mut splats);
    splats.clear_children();

    let input_splat_count = splats.len();
    wasm_log(&format!("[build-lod] 解码完成，共 {} 个 splat，SH degree={}", input_splat_count, TsplatArray::max_sh_degree(&splats)));

    if !options.skip_validate {
        wasm_log("[build-lod] 验证 splat 数据...");
        for index in 0..splats.len() {
            let splat = splats.get(index);
            if !splat.center().is_finite()
                || !splat.scales().is_finite()
                || !splat.quaternion().is_finite()
                || !splat.opacity().is_finite()
                || !splat.rgb().is_finite()
            {
                anyhow::bail!("输入包含非 finite splat，index={index}。如确认可忽略，请开启 skipValidate。")
            }
        }
    }

    splats.retain(|splat| {
        splat.opacity() > 0.0
            && splat.max_scale() > 0.0
            && splat.quaternion().is_finite()
            && splat.quaternion().length() > 0.0
    });
    wasm_log(&format!("[build-lod] 过滤后剩余 {} 个 splat（移除 {} 个无效）", splats.len(), input_splat_count - splats.len()));

    if let Some(max_sh) = options.max_sh {
        splats.set_max_sh_degree(max_sh.min(3));
        normalize_sh_degree(&mut splats);
        wasm_log(&format!("[build-lod] max_sh 设为 {}，归一化后 SH degree={}", max_sh, TsplatArray::max_sh_degree(&splats)));
    }

    let mut description = serde_json::Map::new();
    description.insert("input_splat_count".to_string(), serde_json::Value::Number(input_splat_count.into()));
    description.insert("initial_splat_count".to_string(), serde_json::Value::Number(splats.len().into()));
    description.insert("method".to_string(), serde_json::Value::String(options.algorithm.clone()));
    description.insert("lod_base".to_string(), serde_json::Number::from_f64(lod_base(options) as f64).unwrap().into());

    let base = lod_base(options).clamp(1.1, 16.0);
    wasm_log(&format!("[build-lod] 开始 LOD 计算，算法={}，base={}...", options.algorithm, base));
    match options.algorithm.as_str() {
        "quick" => tiny_lod::compute_lod_tree(&mut splats, 1.5, false, wasm_log),
        "quality" => bhatt_lod::compute_lod_tree(&mut splats, 1.75, wasm_log),
        "tiny" => tiny_lod::compute_lod_tree(&mut splats, base, false, wasm_log),
        "bhatt" => bhatt_lod::compute_lod_tree(&mut splats, base, wasm_log),
        other => anyhow::bail!("未知 LOD 算法：{}", other),
    }

    description.insert("final_splat_count".to_string(), serde_json::Value::Number(splats.len().into()));
    wasm_log(&format!("[build-lod] LOD 计算完成，总 splat 数={}", splats.len()));

    wasm_log("[build-lod] chunk_tree 排列中...");
    chunk_tree::chunk_tree(&mut splats, 0, wasm_log);
    wasm_log("[build-lod] 编码 LOD opacity...");
    splats.encode_lod_opacity();

    if options.inflate {
        for i in 0..splats.len() {
            let mut splat = splats.get_mut(i);
            if splat.opacity() > 1.0 {
                let d = splat.opacity() * 4.0 - 3.0;
                let opacity = ((d * d - 1.0) / std::f32::consts::E).exp();
                let rescale = opacity.powf(1.0 / 3.0);
                splat.set_scales(splat.scales() * rescale);
                splat.set_opacity(1.0);
            }
        }
        description.insert("inflate_scale".to_string(), serde_json::Value::Bool(true));
    }

    wasm_log(&format!("[build-lod] 编码输出格式={}...", options.output_format));
    let base_name = sanitize_base_name(&options.filename_base);
    match options.output_format.as_str() {
        "rad" => encode_rad(splats, &base_name, description, false),
        "rad-chunked" => encode_rad(splats, &base_name, description, true),
        "spz" => encode_spz(splats, &base_name),
        "spz-chunked" => encode_spz_chunked(splats, &base_name),
        other => anyhow::bail!("未知输出格式：{}", other),
    }
}

fn lod_base(options: &BuildLodOptions) -> f32 {
    match options.algorithm.as_str() {
        "quick" => 1.5,
        "quality" => 1.75,
        _ => options.base,
    }
}

fn normalize_sh_degree(splats: &mut GsplatArray) {
    let len = splats.len();
    let available = if splats.sh3.len() == len {
        3
    } else if splats.sh2.len() == len {
        2
    } else if splats.sh1.len() == len {
        1
    } else {
        0
    };
    if TsplatArray::max_sh_degree(splats) > available {
        splats.set_max_sh_degree(available);
    }
}

fn encode_rad<TS>(splats: TS, base_name: &str, description: serde_json::Map<String, serde_json::Value>, chunked: bool) -> anyhow::Result<Vec<(String, Vec<u8>)>>
where
    TS: SplatGetter,
{
    let mut encoder = RadEncoder::new(splats);
    encoder.resolve_encoding();
    let comment = serde_json::to_string_pretty(&description)?;
    let mut encoder = encoder.with_comment(comment);
    let mut main = Vec::new();
    if chunked {
        let chunk_prefix = format!("{base_name}-");
        let chunks = encoder.encode_with_chunks(&mut main, &chunk_prefix)?;
        let mut outputs = vec![(format!("{base_name}.rad"), main)];
        outputs.extend(chunks);
        Ok(outputs)
    } else {
        encoder.encode(&mut main)?;
        Ok(vec![(format!("{base_name}.rad"), main)])
    }
}

fn encode_spz<TS>(splats: TS, base_name: &str) -> anyhow::Result<Vec<(String, Vec<u8>)>>
where
    TS: SplatGetter,
{
    let bytes = SpzEncoder::new(splats).encode()?;
    Ok(vec![(format!("{base_name}.spz"), bytes)])
}

fn encode_spz_chunked<TS>(splats: TS, base_name: &str) -> anyhow::Result<Vec<(String, Vec<u8>)>>
where
    TS: SplatGetter + TsplatArray,
{
    let mut outputs = Vec::new();
    let num_chunks = splats.len().div_ceil(65536);
    for chunk in 0..num_chunks {
        let start = chunk * 65536;
        let count = (splats.len() - start).min(65536);
        let subset = splats.clone_subset(start, count);
        let bytes = SpzEncoder::new(subset).encode()?;
        outputs.push((format!("{base_name}-{chunk}.spz"), bytes));
    }
    Ok(outputs)
}

fn outputs_to_js(outputs: Vec<(String, Vec<u8>)>) -> Result<JsValue, JsValue> {
    let array = Array::new();
    for (name, data) in outputs {
        let object = Object::new();
        Reflect::set(&object, &JsValue::from_str("name"), &JsValue::from_str(&name))?;
        let bytes = Uint8Array::from(data.as_slice());
        Reflect::set(&object, &JsValue::from_str("data"), &bytes.into())?;
        array.push(&object);
    }
    Ok(array.into())
}

fn sanitize_base_name(input: &str) -> String {
    let trimmed = input.trim().trim_end_matches('.');
    let mut output = String::new();
    for ch in trimmed.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' { output.push(ch); }
        else { output.push('-'); }
    }
    if output.is_empty() { "output-lod".to_string() } else { format!("{output}-lod") }
}

fn js_error(message: String) -> JsValue {
    js_sys::Error::new(&message).into()
}

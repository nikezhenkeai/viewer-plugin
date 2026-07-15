export default function appendHeaderToURL(url: string, header: Record<string, string>) {
  let queryParams = '';
  for (const key of Object.keys(header)) {
    if (Object.prototype.hasOwnProperty.call(header, key)) {
      queryParams += `${encodeURIComponent(key)}=${encodeURIComponent(header[key])}&`;
    }
  }
  queryParams = queryParams.slice(0, -1);
  return `${url}?${queryParams}`;
}

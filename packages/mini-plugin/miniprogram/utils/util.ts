export const formatTime = (date: Date) => {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = date.getHours();
  const minute = date.getMinutes();
  const second = date.getSeconds();

  return `${[year, month, day].map(formatNumber).join('/')} ${[hour, minute, second].map(formatNumber).join(':')}`;
};

const formatNumber = (n: number) => {
  const s = n.toString();
  return s[1] ? s : `0${s}`;
};

/**
 * Convert a JSON object to a URL query string with parameters connected by '&'
 * @param params - The JSON object to convert
 * @returns A string with parameters connected by '&' symbols
 */
export const objectToQueryString = (params: Record<string, any>): string =>
  Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null)
    .map((key) => {
      const value = typeof params[key] === 'object' ? JSON.stringify(params[key]) : params[key];
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    })
    .join('&');

/**
 * Extract the query string part from a URL (everything after the '?' character)
 * @param url - The URL string to parse
 * @returns The query string part of the URL (without the '?' character)
 */
export const getQueryString = (url: string): string => {
  const questionMarkIndex = url.indexOf('?');
  if (questionMarkIndex === -1) {
    return '';
  }
  return url.substring(questionMarkIndex + 1);
};

export const extractSceneUrl = (url: string, key: string) => {
  let hashPart = url.split('#')[1] || '';
  let queryPart = hashPart.split('?')[1] || '';
  const result: any = {};
  queryPart.split("&").forEach(pair => {
    let [k, v] = pair.split("=");
    if (k) result[k] = v;
  });
  return result[key];
}
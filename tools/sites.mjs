// 三份圣诞树：每份一个内容文件夹（content/<文件夹>/），部署到各自的网址 https://ayano-kk.github.io/christmas-tree/<slug>/
// max：照片位数量（照片、视频、实况照片合计）
export const SITES = [
  { folder: '坨坨圣诞树', slug: 'tuotuo', max: 10 },
  { folder: '南瓜圣诞树', slug: 'nangua', max: 10 },
  { folder: '魔仙堡圣诞树', slug: 'moxianbao', max: 30 },
];

// 按 slug 或文件夹名找；找不到（比如 vite 默认的 development 模式）就用第一份
export function getSite(key) {
  return SITES.find((s) => s.slug === key || s.folder === key) || SITES[0];
}

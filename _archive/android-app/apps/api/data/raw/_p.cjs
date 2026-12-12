const fs = require('node:fs');
const d = JSON.parse(fs.readFileSync('BreakdownData.json','utf8'));
const list = Array.isArray(d) ? d : (d.exercises || d.data || Object.values(d)[0]);
console.log('类型:', Array.isArray(d) ? 'array' : Object.keys(d).slice(0,6));
console.log('条目数:', Array.isArray(list) ? list.length : 'n/a');
const first = Array.isArray(list) ? list[0] : null;
if (first) {
  console.log('字段:', Object.keys(first).join(','));
  console.log('样例:', JSON.stringify(first).slice(0, 700));
}
// 找中文名 + 图片
const out = [];
for (const e of (Array.isArray(list) ? list : [])) {
  const urls = e.display_image_urls || e.displayImageUrls || {};
  const f = urls.female || urls.Female;
  const m = urls.male || urls.Male;
  out.push({ id: e.id, zh: e.search_aliases?.zh?.[0] || e.name_zh || e.name, en: e.search_aliases?.en?.[0] || e.name_en, f, m });
}
const withImg = out.filter(x => x.f || x.m);
console.log('\n有图的:', withImg.length, '/', out.length);
const picks = withImg.filter(x => /深蹲|卧推|硬拉|划船|推举|弯举|下拉|腿举|卷腹|平板|箭步|俯卧撑/.test(x.zh || '')).slice(0, 14);
for (const p of picks) console.log(`${p.zh} | ${p.m || p.f}`);
fs.writeFileSync('_ex_imgs.json', JSON.stringify(withImg.slice(0, 40), null, 1));

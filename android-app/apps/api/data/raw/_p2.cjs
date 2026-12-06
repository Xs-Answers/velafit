const fs = require('node:fs');
const d = JSON.parse(fs.readFileSync('BreakdownData.json','utf8'));
const all = d.exercises;
const want = ['深蹲','卧推','硬拉','划船','引体','下拉','腿举','弯举','卷腹','箭步','侧平举','俯卧撑','推举','三头'];
const picked = [];
for (const w of want) {
  const hit = all.find(e => (e.search_aliases?.zh?.[0] || '').includes(w) && !picked.some(p => p.zh === e.search_aliases.zh[0]));
  if (hit) picked.push({ zh: hit.search_aliases.zh[0], en: hit.search_aliases.en?.[0], img: hit.display_image_urls.default || hit.display_image_urls.male, female: hit.display_image_urls.female });
}
console.log(JSON.stringify(picked, null, 1));

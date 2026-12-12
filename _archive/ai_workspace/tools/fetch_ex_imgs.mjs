// 把 Orea 动作库（BreakdownData.json）里的示范图下载到设计目录
// 用法: node ai_workspace/tools/fetch_ex_imgs.mjs design/orea-fitness/assets/ex
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';

const rawPath = 'android-app/apps/api/data/raw/BreakdownData.json';
const outDir = process.argv[2] || 'design/orea-fitness/assets/ex';

const db = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
const all = db.exercises || db;

// key(英文文件名) <- 中文关键词
const pick = {
  bench: '卧推', squat: '深蹲', deadlift: '硬拉', pulldown: '高位下拉',
  row: '划船', curl: '弯举', lunge: '箭步', plank: '平板支撑',
  pullup: '引体', press: '推举', lateral: '侧平举', legpress: '腿举',
  chestfly: '夹胸', shoulder: '肩推', crunch: '卷腹', run: '跑步'
};

const zhOf = (e) => (e.search_aliases?.zh?.[0] || e.name_zh || e.name || '');

function firstMatch(pattern) {
  return all.find((e) => zhOf(e).includes(pattern));
}

fs.mkdirSync(outDir, { recursive: true });

function get(url, dest) {
  return new Promise((resolve, reject) => {
    const f = fs.createWriteStream(dest);
    https
      .get(url, (r) => {
        if (r.statusCode !== 200) {
          r.destroy();
          reject(new Error(`${r.statusCode} ${url}`));
          return;
        }
        r.pipe(f);
        f.on('finish', () => f.close(() => resolve(fs.statSync(dest).size)));
      })
      .on('error', reject);
  });
}

const report = [];
for (const [key, pattern] of Object.entries(pick)) {
  const hit = firstMatch(pattern);
  if (!hit) {
    report.push(`${key}\tMISS\t${pattern}`);
    continue;
  }
  const urls = hit.display_image_urls || {};
  const url = urls.default || urls.male || urls.female;
  if (!url) {
    report.push(`${key}\tNOIMG\t${zhOf(hit)}`);
    continue;
  }
  const dest = path.join(outDir, `${key}.png`);
  try {
    const size = await get(url, dest);
    report.push(`${key}\tOK\t${zhOf(hit)}\t${size}`);
  } catch (err) {
    report.push(`${key}\tERR\t${err.message}`);
  }
}

console.log(report.join('\n'));

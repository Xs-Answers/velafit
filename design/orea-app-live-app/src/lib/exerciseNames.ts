/**
 * 动作名中文翻译：按词组最长匹配拼中文名，翻不出来的词丢掉，全丢光就退回英文原名。
 * 动作库 1324 条，命名是「器械 + 姿势 + 动作」的组合，词表足够覆盖绝大部分。
 */
const DICT: Record<string, string> = {
  // 器械
  'barbell': '杠铃', 'dumbbell': '哑铃', 'cable': '绳索', 'kettlebell': '壶铃',
  'smith machine': '史密斯', 'machine': '器械', 'leverage machine': '器械',
  'ez barbell': '曲杆', 'olympic barbell': '奥林匹克杠', 'trap bar': '六角杠',
  'body weight': '自重', 'weighted': '负重', 'band': '弹力带', 'resistance band': '弹力带',
  'stability ball': '瑞士球', 'bosu ball': '波速球', 'medicine ball': '药球',
  'sled machine': '雪橇', 'stationary bike': '单车', 'elliptical machine': '椭圆机',
  'stepmill machine': '踏步机', 'skierg machine': '滑雪机', 'upper body ergometer': '手摇车',
  'rope': '绳', 'roller': '泡沫轴', 'wheel roller': '健腹轮', 'hammer': '锤', 'tire': '轮胎',
  'assisted': '辅助', 'smr': '筋膜放松',
  // 姿势 / 方向
  'seated': '坐姿', 'standing': '站姿', 'lying': '仰卧', 'prone': '俯卧',
  'incline': '上斜', 'decline': '下斜', 'flat': '平板', 'bent over': '俯身',
  'single arm': '单臂', 'one arm': '单臂', 'single leg': '单腿', 'one leg': '单腿',
  'alternate': '交替', 'alternating': '交替', 'reverse': '反向', 'close grip': '窄距',
  'wide grip': '宽距', 'behind neck': '颈后', 'overhead': '过头', 'side': '侧向',
  'lateral': '侧向', 'front': '前', 'rear': '后', 'back': '背', 'high': '高位',
  'low': '低位', 'kneeling': '跪姿', 'twisting': '转体', 'swing': '摇摆',
  'cross': '交叉', 'twist': '转体', 'leg': '腿', 'hip': '髋', 'waist': '腰部',
  'full': '全', 'half': '半', 'quarter': '四分之一', 'finger': '手指',
  '45°': '45°', '90°': '90°', 'v': 'V 字',
  // —— 补齐动作库里的细分词 ——
  'heel toucher': '触足', 'heel touchers': '触足', 'toe touch': '触脚尖', 'air bike': '空中自行车', 'bike': '单车',
  'all fours': '四点跪姿', 'squad': '深蹲', 'archer': '弓箭', '3/4': '四分之三',
  'arm slinger': '摆臂', 'hanging': '悬垂', 'knee raise': '举膝', 'leg raise': '举腿',
  'throw down': '下抛', 'piriformis': '梨状肌', 'gluteus': '臀肌', 'glutes': '臀肌',
  'hamstring': '腘绳肌', 'calves': '小腿', 'ankle': '踝', 'circular': '绕环', 'circles': '绕环',
  'parallel': '平行', 'lateral pulldown': '侧向下拉', 'squat stretch': '深蹲拉伸',
  'buttock': '臀部', 'oblique': '腹斜肌', 'lower back': '下背', 'upper back': '上背',
  'rear delt': '三角肌后束', 'chest': '胸部', 'biceps': '肱二头肌', 'triceps': '肱三头肌',
  'hip flexor': '髋屈肌', 'abductor': '外展肌', 'adductor': '内收肌', 'sit': '坐姿',
  'forward': '前向', 'backward': '后向', 'upward': '向上', 'downward': '向下',
  // 动作
  'bench press': '卧推', 'chest press': '推胸', 'shoulder press': '肩上推举',
  'military press': '军式推举', 'push press': '借力推举', 'press': '推举',
  'push up': '俯卧撑', 'pushup': '俯卧撑', 'pull up': '引体向上', 'chin up': '反手引体',
  'sit up': '仰卧起坐', 'crunch': '卷腹', 'plank': '平板支撑', 'dip': '双杠臂屈伸',
  'squat': '深蹲', 'front squat': '前蹲', 'deadlift': '硬拉', 'stiff leg deadlift': '直腿硬拉',
  'romanian deadlift': '罗马尼亚硬拉', 'good morning': '早安式', 'lunge': '弓步',
  'split squat': '分腿蹲', 'step up': '台阶', 'leg press': '腿举', 'leg extension': '腿屈伸',
  'leg curl': '腿弯举', 'calf raise': '提踵', 'hip thrust': '臀推', 'glute bridge': '臀桥',
  'hip abduction': '髋外展', 'hip adduction': '髋内收', 'kickback': '后踢',
  'row': '划船', 'pulldown': '下拉', 'pullover': '仰卧上拉', 'shrug': '耸肩',
  'curl': '弯举', 'preacher curl': '牧师凳弯举', 'hammer curl': '锤式弯举',
  'wrist curl': '腕弯举', 'extension': '臂屈伸', 'kick': '踢', 'raise': '上举',
  'fly': '飞鸟', 'flye': '飞鸟', 'pec deck': '蝴蝶机', 'face pull': '面拉',
  'upright row': '直立划船', 'thruster': '推举深蹲', 'clean': '翻站', 'snatch': '抓举',
  'jerk': '挺举', 'burpee': '波比跳', 'mountain climber': '登山跑',
  'jumping jack': '开合跳', 'jump': '跳跃', 'skipping': '跳绳', 'run': '跑',
  'walk': '走', 'cycle': '骑车', 'stretch': '拉伸', 'rollout': '卷腹轮',
  'rotation': '旋转', 'hold': '保持', 'carry': '负重行走',
  'drag': '拉', 'push': '推', 'pull': '拉', 'arch': '反弓', 'bridge': '桥',
  'hyperextension': '背伸', 'side bend': '侧屈', 'bend': '弯曲', 'fold': '折叠',
  'circle': '绕环', 'clap': '击掌', 'reach': '伸展', 'catch': '接', 'throw': '抛',
  'hop': '小跳', 'skip': '跳', 'bear crawl': '熊爬', 'inchworm': '毛毛虫',
  'scissor': '剪刀腿', 'flutter': '打水', 'jackknife': '折刀', 'hollow': '空心',
  'windmill': '风车', 'flag': '旗', 'lever': '杠杆', 'skull crusher': '仰卧臂屈伸',
  'pushdown': '下压', 'pulley': '滑轮', 'smith': '史密斯'
}

const MAX_WORDS = 4

export function zhName(en: string): string {
  const words = en.toLowerCase().replace(/[-_()]/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
  const out: string[] = []
  let i = 0
  while (i < words.length) {
    let hit = false
    for (let n = Math.min(MAX_WORDS, words.length - i); n >= 1; n--) {
      const chunk = words.slice(i, i + n).join(' ')
      const zh = DICT[chunk]
      if (zh) {
        out.push(zh)
        i += n
        hit = true
        break
      }
    }
    if (!hit) i += 1
  }
  const zh = out.join('')
  return zh || en
}

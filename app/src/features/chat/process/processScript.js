/**
 * 过程胶囊本地演示脚本（Mock）。
 * 仅用于前端交互演示：阶段、事件、等待协议与节奏均为静态构造，
 * 后续接入真实任务事件时，由后端事件按同一视图模型驱动，替换本文件即可。
 */

/** 单次思考 / 工具动作的演示停留时长（毫秒） */
export const EVENT_DURATION = {
  think: 900,
  tool: 1100
};

/** 结论各内容块的揭示节奏（毫秒），从过程完成开始计时 */
export const REVEAL_TIMELINE = {
  code: 450,
  cites: 900,
  cards: 1300
};

/**
 * 过程正文流式打印节奏（与交互线框一致）。
 * step：每帧追加字符数；interval：帧间隔；holdAfter：打印完到标记完成的停留；
 * minDuration：工具调用段即使文本较短也至少呈现的“调用中”时长。
 */
export const STREAM_TIMING = {
  think: { step: 1, interval: 34, holdAfter: 260 },
  toolMain: { step: 1, interval: 20, minDuration: 620 },
  toolResult: { step: 1, interval: 22, holdAfter: 320 },
  toolFallback: 500
};

/**
 * 口径确认等待卡：快捷单选，点击即提交。
 * 字段协议同时支持卡片式单选 / 多选 / 文本 / 多行 / 数值 / 日期 / 下拉 /
 * 开关 / 产物多选 / 危险确认 / 凭证等形态，见 WaitCard.vue。
 */
export const CALIBER_WAIT = {
  id: 'caliber',
  question: '按哪种时延口径统计 7 号链路？',
  instant: true,
  fields: [
    {
      key: 'caliber',
      type: 'radio',
      variant: 'buttons',
      required: true,
      options: [
        { value: 'oneway', label: '单向时延（推荐）', primary: true },
        { value: 'rtt', label: '往返时延' }
      ]
    }
  ],
  /** 提交后在原位置展示的结果说明 */
  resolveText(payload) {
    const label = payload.caliber === 'rtt' ? '往返时延' : '单向时延';
    return `已按「${label}」继续，口径将写入本次分析说明。`;
  }
};

/**
 * 备用：参数表单等待协议（演示通用表单能力，当前主流程未自动触发）。
 * 接入真实任务时可由后端在需要补参时下发同类结构。
 */
export const PARAM_FORM_WAIT = {
  id: 'query-params',
  question: '请填写查询条件',
  submitText: '应用并继续',
  cancelText: '重置',
  fields: [
    { key: 'target', label: '对象名称', type: 'text', required: true, placeholder: '请输入名称或编号', span: 2 },
    {
      key: 'granularity', label: '统计粒度', type: 'select', span: 1,
      options: [
        { value: '5m', label: '5 分钟' },
        { value: '1h', label: '1 小时' },
        { value: '1d', label: '1 天' }
      ],
      default: '5m'
    },
    { key: 'threshold', label: '阈值（可选）', type: 'number', span: 1, placeholder: '如 100' },
    { key: 'startAt', label: '开始时间', type: 'date', span: 1, default: '2026-12-15 00:00' },
    { key: 'endAt', label: '结束时间', type: 'date', span: 1, default: '2026-12-18 00:00' },
    { key: 'autoReport', label: '完成后自动生成汇总报告', type: 'switch', span: 2, default: true }
  ]
};

/** 备用：危险操作二次确认协议 */
export const DANGER_WAIT = {
  id: 'danger-confirm',
  danger: true,
  question: '是否允许执行该操作？',
  alert: '该操作可能修改或覆盖已有内容，执行后无法撤销。请确认影响范围后再继续。',
  submitText: '确认执行',
  cancelText: '拒绝',
  rememberKey: '本次会话内对同类操作不再询问'
};

/**
 * 五个工作阶段。第三个阶段由上一步结果动态触发，初始不展示。
 * event.detail.kind: text（思考正文）| code（脚本）| kv（键值结果）
 */
export function buildPhases() {
  return [
    {
      key: 'phase-caliber',
      title: '确认分析口径与数据范围',
      tool: 'dataset.meta',
      sub: '读取数据集元信息，口径不明确时先确认',
      doneSub: 'DS-01：72 小时、30 条链路、5 分钟粒度 · 1s',
      dur: '3s',
      initialVisible: true,
      waitAfter: 0,
      wait: CALIBER_WAIT,
      events: [
        {
          type: 'think',
          summary: '未指定时延口径，单向与往返不能混算，需要先确认',
          text: '用户未明确时间窗和时延口径。时间窗可先按数据集默认的近 72 小时处理；但单向时延与往返时延口径不同，混算会影响越限阈值，需要用户确认后再查询。'
        },
        {
          type: 'tool',
          name: 'dataset.meta',
          runningMeta: '读取数据集元信息…',
          doneMeta: '返回 DS-01 元信息 · 1s',
          detail: {
            kind: 'kv',
            content:
              'dataset: DS-01 演示数据集\nrange: 72h，30 条链路，5min 粒度\nmetric: one_way_delay_ms\nnote: 含两段阶跃劣化与一处丢包突增，为构造数据'
          }
        }
      ]
    },
    {
      key: 'phase-aggregate',
      title: '聚合分位指标并对比基线',
      tool: 'metric.query',
      sub: '按链路计算 P50 / P95 / P99，与前 24 小时基线比较',
      doneSub: '30 条链路 × 864 个时间点，发现 9 号丢包突增 · 6s',
      dur: '9s',
      initialVisible: true,
      events: [
        {
          type: 'think',
          summary: '同时看分位水平、越限时段与丢包，异常信号可能触发追加分析',
          text: '按链路、5 分钟窗口聚合 P50/P95/P99 并对比基线。若结果中出现丢包突增等新信号，需要先判断是否为持续劣化，再决定是否进入趋势归因，避免把瞬时抖动误判为结构性问题。'
        },
        {
          type: 'tool',
          name: 'metric.query',
          runningMeta: '30 条链路分位聚合中…',
          doneMeta: '30 条链路 × 864 个时间点 · 6s',
          detail: {
            kind: 'code',
            content:
              'df = pd.read_csv("delay_log.csv", parse_dates=["ts"])\nq = (df.groupby("link_id")["delay_ms"]\n       .quantile([0.5, 0.95, 0.99]).unstack())\nprint(q.sort_values(0.99, ascending=False).head(10))'
          },
          result: {
            kind: 'kv',
            content:
              'link_id  p50    p95     p99     over_limit_min  loss_peak\n7         41.2   88.6    121.4   47              0.1%\n9         38.7   61.0    96.8    12              1.8%（短时突增）\n其余 28 条链路均在周期波动范围内'
          }
        }
      ]
    },
    {
      key: 'phase-loss-check',
      title: '复核 9 号链路丢包突增',
      tool: 'loss.check',
      sub: '由分位查询结果触发的临时下钻',
      doneSub: '60 分钟长窗复核：短时突发，未见持续丢包 · 4s',
      dur: '6s',
      initialVisible: false,
      dynamic: true,
      events: [
        {
          type: 'think',
          summary: '9 号链路出现 1.8% 丢包峰值，需要拉长窗口确认是否持续',
          text: '分位结果显示 9 号链路时延越限时长有限，但伴随短时丢包突增。需要用更长窗口复核丢包率与持续时间，判断是瞬时网络抖动还是持续性劣化，再决定是否写入异常清单。'
        },
        {
          type: 'tool',
          name: 'loss.check',
          runningMeta: '60 分钟长窗复核中…',
          doneMeta: '60 分钟长窗复核 · 4s',
          detail: {
            kind: 'kv',
            content:
              'window: 60min\nloss_rate_peak: 1.8%（约 6 分钟）\nloss_rate_after: < 0.2%\nconclusion: 短时突发，长窗未见持续丢包，建议观察并关联链路负载'
          }
        }
      ]
    },
    {
      key: 'phase-trend',
      title: '识别趋势与突变点',
      tool: 'stl_decompose · pelt_detect',
      sub: '区分结构性劣化、周期波动与事件关联',
      doneSub: '漂移 0.6 ms/min，检出 2 个突变点 · 11s',
      dur: '14s',
      initialVisible: true,
      events: [
        {
          type: 'think',
          summary: '趋势单调抬升且无新增周期，倾向结构性劣化；事件关联仍需佐证',
          text: 'STL 分解后趋势项自昨夜起单调抬升，残差中没有新的周期异常；PELT 检出 2 个突变点，时间上接近一次切换事件。但“时间接近”只能支持疑似关联，定性还需要路由配置变更记录。'
        },
        {
          type: 'tool',
          name: 'stl_decompose / pelt_detect',
          runningMeta: '趋势分解与突变点检测中…',
          doneMeta: '漂移约 0.6 ms/min，检出 2 个突变点 · 11s',
          detail: {
            kind: 'kv',
            content:
              'trend_slope: +0.6 ms/min（21:40 后）\nseasonal: 与轨道周期一致，无新增周期分量\nchangepoints: 2 个，与切换事件偏差 ≤ 90s\nconfidence: 结构性劣化=可复算；事件关联=疑似'
          }
        }
      ]
    },
    {
      key: 'phase-artifact',
      title: '生成分析产物',
      tool: 'write_artifact',
      sub: '按输出契约生成报告、清单与图表',
      doneSub: '已登记 5 份产物 · 8s',
      dur: '10s',
      initialVisible: true,
      events: [
        {
          type: 'think',
          summary: '报告、清单与图表使用同一套指标口径，包含丢包复核结论',
          text: '按任务输出契约生成 Markdown 分析稿、Excel 异常清单、HTML 趋势图与时序看板、PNG 分布图；9 号链路丢包复核结论同步写入报告与清单，所有产物引用同一份计算结果。'
        },
        {
          type: 'tool',
          name: 'write_artifact',
          runningMeta: '正在写入产物…',
          doneMeta: '已登记 5 份产物 · 8s',
          detail: {
            kind: 'kv',
            content:
              '时延态势与趋势分析.md      18.6 KB\n异常链路清单.xlsx           7.2 KB\n时延趋势折线图.html\n遥测时序可视化分析.html\n链路时延分位分布.png        1200 × 760'
          }
        }
      ]
    }
  ];
}

/** 深拷贝一份可播放的阶段运行时状态，未发生的阶段 / 事件默认隐藏 */
export function createRuntimePhases() {
  return buildPhases().map((phase) => ({
    ...phase,
    state: 'pending', // pending | running | waiting | done | stopped | error
    // 走一步看一步：尚未播放到的阶段不占位，由播放循环到达时再显示
    visible: false,
    manualOpen: false,
    events: phase.events.map((ev) => ({
      ...ev,
      state: 'pending', // pending | running | done | error
      visible: false,
      manualOpen: false,
      // 流式输出中的可见文本；原始全文保留在 ev.text / ev.detail / ev.result，
      // 播放时逐字切片写入这两个字段，停止时保留已输出片段，重跑时清空。
      stream: '',
      streamResult: '',
      // 当前正在打印的文本段：main（思考正文 / 调用内容）| result（工具返回）| null
      streamingPart: null
    }))
  }));
}

export function formatElapsed(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 高中数学知识图谱 v1.0
 * - 分块：集合与逻辑→函数→三角→数列→向量→立体几何→解析几何→导数→概率统计
 * - 每个 knowledge 点带 tag：exam(高考同步) / strengthen(强基) / competition(竞赛)
 * - 每个 knowledge 点可挂推荐视频(bvid), 母题示意(题干+解法), 二级结论摘要
 * 这是一个 seed 文件，后续用 KV/SQLite 持久化后可在前端管理。
 */

export const KNOWLEDGE_GRAPH = [
  {
    chapter: '集合与常用逻辑用语',
    points: [
      { id: 'set_basic', name: '集合的概念与表示', level: 'exam', difficulty: 'L1',
        second_concl: '空集是任何集合的子集；子集个数 = 2^n',
        videos: [], questions: [] },
      { id: 'set_ops', name: '集合的运算', level: 'exam', difficulty: 'L1',
        second_concl: 'Venn 图数格子法；A∪B 的补 = A补 ∩ B补',
        videos: [], questions: [] },
      { id: 'logic_prop', name: '充分必要条件', level: 'exam', difficulty: 'L2',
        second_concl: '小推大；逆否命题等价',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '函数',
    points: [
      { id: 'func_def', name: '函数的概念与定义域', level: 'exam', difficulty: 'L1',
        second_concl: '分母≠0，根号内≥0，对数真数>0',
        videos: [], questions: [] },
      { id: 'func_mono', name: '单调性与最值', level: 'exam', difficulty: 'L2',
        second_concl: '复合函数同增异减',
        videos: [], questions: [] },
      { id: 'func_par', name: '奇偶性', level: 'exam', difficulty: 'L1',
        second_concl: '定义域关于原点对称是前提',
        videos: [], questions: [] },
      { id: 'func_period', name: '周期性', level: 'exam', difficulty: 'L2',
        second_concl: 'f(x+T)=f(x)；f(x+a)=-f(x) => T=2a',
        videos: [], questions: [] },
      { id: 'func_power_exp_log', name: '幂指对函数综合', level: 'exam', difficulty: 'L3',
        second_concl: '指数爆炸 vs 对数缓慢增长；平移与对称',
        videos: [], questions: [] },
      { id: 'func_zero', name: '函数零点与方程根', level: 'exam', difficulty: 'L3',
        second_concl: '零点存在定理；二分法；参数讨论取交点',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '三角函数',
    points: [
      { id: 'trig_def', name: '三角函数定义', level: 'exam', difficulty: 'L1',
        second_concl: '单位圆；同角三角关系 sin²+cos²=1',
        videos: [], questions: [] },
      { id: 'trig_img', name: '图像与性质', level: 'exam', difficulty: 'L2',
        second_concl: '五点作图；周期 T=2π/ω；振幅 A=|y_max|',
        videos: [], questions: [] },
      { id: 'trig_id', name: '三角恒等变换', level: 'exam', difficulty: 'L3',
        second_concl: '和差倍半角；辅助角公式 a sinx + b cosx = √(a²+b²) sin(x+φ)',
        videos: [], questions: [] },
      { id: 'triangle_solve', name: '解三角形', level: 'exam', difficulty: 'L2',
        second_concl: '正余弦定理；射影定理 a²=b²+c²-2bc cosA；面积 S=1/2 bc sinA',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '数列',
    points: [
      { id: 'seq_ar', name: '等差数列', level: 'exam', difficulty: 'L2',
        second_concl: 'a_n=a_1+(n-1)d；S_n=n(a_1+a_n)/2；S_k,S_{2k}-S_k,S_{3k}-S_{2k} 仍等差',
        videos: [], questions: [] },
      { id: 'seq_geo', name: '等比数列', level: 'exam', difficulty: 'L2',
        second_concl: 'q=1 时等比求和陷阱；q≠1 时 S_n=a(1-q^n)/(1-q)',
        videos: [], questions: [] },
      { id: 'seq_sum_method', name: '数列求和方法', level: 'exam', difficulty: 'L3',
        second_concl: '裂项相消、错位相减、倒序相加、分组求和、待定系数',
        videos: [], questions: [] },
      { id: 'seq_an_sn', name: 'a_n 与 S_n 关系', level: 'exam', difficulty: 'L3',
        second_concl: 'a_n=S_n-S_{n-1} (n≥2, 注意 n=1)',
        videos: [], questions: [] },
      { id: 'seq_recurrence', name: '递推数列', level: 'strengthen', difficulty: 'L4',
        second_concl: '特征方程法（一阶/二阶常系数线性）；不动点法；同除以 q^n 凑等比',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '平面向量',
    points: [
      { id: 'vec_basic', name: '向量线性运算', level: 'exam', difficulty: 'L1',
        second_concl: '三角形法则/平行四边形法则；坐标化处理一切',
        videos: [], questions: [] },
      { id: 'vec_dot', name: '数量积', level: 'exam', difficulty: 'L2',
        second_concl: 'a·b=|a||b|cosθ；投影；垂直 a·b=0',
        videos: [], questions: [] },
      { id: 'vec_basis', name: '平面向量基本定理', level: 'exam', difficulty: 'L2',
        second_concl: '基底分解；面积 = |det[a,b]|/2',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '立体几何',
    points: [
      { id: 'solid_line_plane', name: '空间点线面位置关系', level: 'exam', difficulty: 'L2',
        second_concl: '平行垂直的判定与性质链；定理反例',
        videos: [], questions: [] },
      { id: 'solid_calc', name: '空间向量与立体几何计算', level: 'exam', difficulty: 'L3',
        second_concl: '建系；法向量；二面角余弦值正负判定看朝向',
        videos: [], questions: [] },
      { id: 'solid_volume', name: '外接球内切球', level: 'strengthen', difficulty: 'L4',
        second_concl: '长方体外接球 R=√(a²+b²+c²)/2；对棱互补模型；构造一球',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '解析几何',
    points: [
      { id: 'conic_line', name: '直线与圆', level: 'exam', difficulty: 'L2',
        second_concl: '点点距、点线距、弦长 = 2√(r²-d²)',
        videos: [], questions: [] },
      { id: 'conic_ellipse', name: '椭圆', level: 'exam', difficulty: 'L3',
        second_concl: '定义 |PF1|+|PF2|=2a；焦点弦通径 2b²/a；焦半径公式',
        videos: [], questions: [] },
      { id: 'conic_hyperbola', name: '双曲线', level: 'exam', difficulty: 'L3',
        second_concl: '渐近线 y=±(b/a)x；等轴双曲线 e=√2；焦点三角形面积',
        videos: [], questions: [] },
      { id: 'conic_parabola', name: '抛物线', level: 'exam', difficulty: 'L3',
        second_concl: '焦点弦 |AB|=x1+x2+p；准线 |PF|=|x-p/2|；中点弦',
        videos: [], questions: [] },
      { id: 'conic_chord', name: '弦长与定点定值', level: 'exam', difficulty: 'L4',
        second_concl: '韦达定理；设线法 vs 设点法；点差法处理中点弦',
        videos: [], questions: [] },
      { id: 'conic_tangent', name: '切线与极线', level: 'strengthen', difficulty: 'L4',
        second_concl: '切点弦方程；极线方程；对偶思想',
        videos: [], questions: [] },
      { id: 'conic_hidden_zeor', name: '隐零点模型', level: 'competition', difficulty: 'L5',
        second_concl: '极值点偏移；齐次化构造',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '导数及其应用',
    points: [
      { id: 'deriv_basic', name: '导数概念与运算', level: 'exam', difficulty: 'L2',
        second_concl: '几何意义：切线斜率；常用求导公式',
        videos: [], questions: [] },
      { id: 'deriv_mono', name: '单调性分析', level: 'exam', difficulty: 'L3',
        second_concl: 'f\'>0 增；f\'=0 临界；穿根法做符号图',
        videos: [], questions: [] },
      { id: 'deriv_extreme', name: '极值与最值', level: 'exam', difficulty: 'L3',
        second_concl: '极值需 f\' 变号；最值比较端点',
        videos: [], questions: [] },
      { id: 'deriv_ineq', name: '不等式证明（放缩）', level: 'exam', difficulty: 'L4',
        second_concl: 'e^x ≥ x+1；lnx ≤ x-1；f(x) ≥ g(x) 常用构造 h(x)=f-g',
        videos: [], questions: [] },
      { id: 'deriv_hidden_zero', name: '隐零点与极值点偏移', level: 'strengthen', difficulty: 'L5',
        second_concl: 'x0 隐含不解出；构造对称函数；比值/差值换元',
        videos: [], questions: [] },
      { id: 'deriv_param', name: '参数讨论与分离', level: 'exam', difficulty: 'L4',
        second_concl: '分离参数 a；洛必达补端点； construct a≥g(x)_max',
        videos: [], questions: [] },
      { id: 'deriv_taylor', name: '泰勒展开降维打击', level: 'competition', difficulty: 'L5',
        second_concl: 'e^x≈1+x+x²/2；ln(1+x)≈x-x²/2；精度匹配',
        videos: [], questions: [] },
    ],
  },
  {
    chapter: '概率与统计',
    points: [
      { id: 'prob_basic', name: '古典概型与几何概型', level: 'exam', difficulty: 'L2',
        second_concl: '有利事件/总事件',
        videos: [], questions: [] },
      { id: 'prob_cond', name: '条件概率与全概率', level: 'exam', difficulty: 'L3',
        second_concl: '贝叶斯公式',
        videos: [], questions: [] },
      { id: 'prob_distribution', name: '离散型随机变量及其分布', level: 'exam', difficulty: 'L3',
        second_concl: '二项分布；超几何分布；期望线性性',
        videos: [], questions: [] },
      { id: 'stat_regress', name: '回归分析与独立性检验', level: 'exam', difficulty: 'L2',
        second_concl: '相关系数 r；卡方 K²',
        videos: [], questions: [] },
    ],
  },
];

/** 扁平化所有知识点便于前端展示 */
export function flattenPoints() {
  return KNOWLEDGE_GRAPH.flatMap(ch =>
    ch.points.map(p => ({ ...p, chapter: ch.chapter })),
  );
}

/** 按知识点 id 查找 */
export function findPoint(id) {
  for (const ch of KNOWLEDGE_GRAPH) {
    for (const p of ch.points) {
      if (p.id === id) return { ...p, chapter: ch.chapter };
    }
  }
  return null;
}

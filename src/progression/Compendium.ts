import type { DiscoveryId } from './DiscoverySignals';
export const BOOK_KEY = 'mininoita_compendium_v1';
export const CATEGORIES = {T:'热与相变',F:'流与燃爆',L:'光与电导',D:'地牢奇谋'} as const;
export type Category=keyof typeof CATEGORIES;
export interface Discovery {
  id:DiscoveryId; category:Category; name:string; principle:string; tip:string; clue:string;
}
const entries:Record<DiscoveryId, [string,string,string,string]>={
  T01:['隔墙传热','热量穿过至少六像素金属，使背面升温超过一百二十度。','把探针插在金属墙的冷端，和热端对照。','哪种隔墙能挡住火，却挡不住热？'],
  T02:['隔墙殉爆','明火没有接触燃料，穿墙的热量仍触发了自燃。','对照实验中关掉热扩散，再观察两侧的温度曲线。','火没有穿墙，隔壁的料仓为什么亮了？'],
  T03:['液氮冰桥','冷凝胶至少把二十格水冻成了连续桥面。','沿水平方向缓缓扫过凝胶喷流，延长冰桥。','试着不用石头，在水面架一座桥。'],
  T04:['急冷黑曜石','岩浆遇水骤凝并冒出蒸汽，遇低温凝胶则释放冷氮气。','看准新凝固的平台，等蒸汽散去再落脚。','滚烫的河上方为何会同时出现石头和白雾？'],
  T05:['铝热穿板','灼热的铝热粉从上向下熔穿了至少四像素厚的楼板。','从正上方瞄准薄楼板，观察下层落点。','有一种发光的粉末，会自己向楼下走。'],
  T06:['烤泥筑墙','至少十五格泥浆受热脱水后，硬化为可承重的陶质材料。','把泥团堆在窄门里，再用杖束烘实。','软泥留下的脚印，能变成坚硬的台阶吗？'],
  T07:['脆化处决','低温脆化使碎裂伤害翻倍，被击碎的敌人无法再行动。','先用冷凝胶脆化目标，再让落石或碎晶击中它。','霜白外壳出现后，试试另一种打击。'],
  T08:['蒸汽破壁','密闭空腔内累积的蒸汽压力冲破了薄壁。','打开气压视图，看压力峰如何随着裂口消退。','白雾被困住时，哪块墙最先松动？'],
  T09:['冷凝回水','蒸汽在冷处凝成水滴，重新下落。','在冷顶棚下观察水滴的聚集位置。','天花板上的白雾，最后去了哪里？'],
  T10:['冰火骤变','同一区域在两秒内经历超过三百度与低于负三十度的温差。','把冷热探针曲线放慢，观察峰谷先后次序。','试试让同一支温度计在两秒内变两次颜色。'],
  T11:['高温晶化','砂粒越过熔点，转变为玻璃态固体。','用红外视图分辨尚未熔化的残砂。','沙堆的表面能不能变得透亮？'],
  F01:['缺氧闷熄','空气场中的氧气不足时，明火熄灭并转入阴燃。','用气体云图比较敞开房间和封闭房间。','同样的木料，哪间屋子的火先消失？'],
  F02:['消防回燃','破口引入的空气与已有热解气混合，产生回燃。','在实验舱外用慢动作和气体探针观察破口。','黑暗的炉室里，消失的火留下了什么？'],
  F03:['焦油烟室','燃烧的粘性焦油使局部可燃气浓度超过百分之五十五。','切到气体云图，查看焦油上方的橙色气团。','一团粘在墙上的焦油，会怎样改变空气？'],
  F04:['乙醚闪爆','微弱火星点燃了游戏中积聚的乙醚气云。','在慢动作回放中区分气云和液面两处亮点。','紫色液滴不见以后，空气里是否还剩下什么？'],
  F05:['爆风移火','压力气流推移火焰或火星至少四十像素，引燃了下游材料。','打开风向箭头，追踪远处第一处新火点。','看一眼冲击波过后，下风侧的木梁。'],
  F06:['热浪偏转','强上升热羽流令轻质物体偏离原有轨迹。','在铸造厂对照热柱内外的弹道。','为什么同一把杖在熔炉边打不直？'],
  F07:['窒息压制','敌人在低氧环境中受到压制，甚至失去行动能力。','用探针记录火灵变弱时的氧气读数。','火灵怕的不只是水；观察它周围的空气。'],
  F08:['油海火潮','两秒内有至少八十格原油被引燃，火势沿连通液面扩散。','在观测模式下比较连续油面与隔开的两池油。','火苗何时会沿水面连成一整条橙线？'],
  F09:['酸雾蚀刻','酸液侵蚀至少三十格固体，同时放出了酸雾。','在观察窗后看腐蚀面怎样逐步下移。','石面在消退：留意上方的绿雾。'],
  F10:['失控铜阀','失效的加压阀连续喷流三秒以上，并把动量注入风场。','从侧面观察喷口，用风速探针寻找流芯。','铜管断裂后的推力，究竟能持续多久？'],
  F11:['高压反冲','法杖注入的冲击气流同时将施法者推向反方向。','在开阔平台试射，比较瞄准方向和自身位移。','让风飞出去的时候，法师自己往哪边走？'],
  L01:['棱镜三裂','聚光束撞上棱镜晶石，分为三条次级光束。','瞄准晶柱中心，观察正前与两侧的光斑。','什么晶体能让一道光留下三个落点？'],
  L02:['折射暗杀','次级折射光束击中了被遮挡、没有直线视野的目标。','利用晶柱侧束覆盖掩体背后的空当。','看不见敌人时，墙边的镜柱还能照到它吗？'],
  L03:['冰镜聚光','曲面折射集中光通量，使焦点附近升温至少八十度。','在焦点位置放温度探针，与镜片边缘比较。','冰镜后面最热的一点位于哪里？'],
  L04:['聚光点火','聚焦后的辐射能转为热，单靠光束便点燃了目标。','在光学台上移开透镜，对比同一位置的升温。','不让火焰接触目标，光斑还能做什么？'],
  L05:['拐角余光','光在有色表面间反弹，让遮住直射光的拐角也获得照明。','在直角暗室切换彩色反弹，比较暗端颜色。','直角走廊尽头那一抹颜色来自哪面墙？'],
  L06:['感电水域','电弧通过至少三十格相连的水体传播。','在浅池边观察电纹到达的最远位置。','两池水之间只差一格时，电能过得去吗？'],
  L07:['湿身触电','敌人身上的水膜令电弧造成额外伤害。','先用水瓶打湿目标，再对照干燥目标的受击反馈。','同一束电击，为什么落在湿身敌人上更重？'],
  L08:['烟雾丁达尔','强光穿过至少二十格烟雾或蒸汽，散射使光路显形。','从侧面观察灯与蒸汽之间的光晕。','让原本看不见的光路在空气中显形。'],
  L09:['铝热炽辉','极暗环境中的铝热火或岩浆，仍是强烈的局部照明源。','在暗层观察亮源附近的墙面反光。','哪怕永夜停电，地面仍可能发亮。'],
  L10:['焦散折射','光线穿过曲面透明介质时改变方向，形成折射亮带。','比较弯曲液面和平直液面投下的光纹。','水面的弧度为何会改变下面那条亮纹？'],
  D01:['破顶奇袭','上层楼板被破坏后，泄下的物质造成了一次破顶击杀。','在小地图寻找位于敌群上方的琥珀色泄洪点。','不用直接瞄准敌人，试试观察它的天花板。'],
  D02:['断链砸杀','铁链失去承重能力，坠落的重物击中了敌人。','先观察吊物的垂线，再从侧面切断锚点。','矿道里垂着一条铁链，它在托住什么？'],
  D03:['秘室破壁','穿过十六像素厚的隐蔽墙后，你进入了隐藏炼金室。','沿砖缝检查与周围不连续的墙面。','有些房间的门，看起来和墙没有区别。'],
  D04:['诅咒生还','你在开启诅咒宝箱后，度过了完整的二十五秒易伤期。','决定开箱前先看退路与附近掩体。','有种宝箱的真正代价，在打开之后才出现。'],
  D05:['挑战密库','完成限定击杀条件后，破顶挑战门为你开启。','先读门上的条件，再决定从哪层出手。','密库守门的不一定是一把钥匙。'],
  D06:['酸囊反杀','酸液虫的背囊破裂，溅出的酸液击杀了另一只敌人。','观察虫群的相对位置，优先瞄准绿囊。','背上的绿囊破裂后，谁离它最近？'],
  D07:['水熄引信','水或冷凝胶浇灭了冲锋火药甲虫的引信。','等到红点闪烁，再把水泼在甲虫身上。','红点越闪越快；哪种载体能让它安静下来？'],
  D08:['剥壳断链','同一战斗中，炉心护壳被剥离，三条承重链也全部断裂。','在楼上观察蓄液槽，在大厅观察三个锚点。','炉心的护甲与悬吊系统，能在同一场战斗里失效吗？'],
  D09:['炉心终结','深度四的炼金聚合炉心被击败，通往两种结局的门已经打开。','先辨认左右门的标记，再决定带走核心或下潜。','四层之下，谁在为这座地牢供热？'],
  D10:['踏入深渊','击败炉心后，你保留现有装备进入了深度五以后的无限深渊。','进门前查看下一层异变，调整法杖和元素瓶。','炉心熄灭之后，哪扇门没有尽头？'],
  D11:['抽柱塌方','切断关键支撑柱或承重拱脚后，失衡墙体将化为刚体轰然砸落，无视常规护甲。',
    '观察承重构件下方的敌人，破坏支撑后避开落点。','失去最后一根支柱的拱顶，会压中谁？'],
  D12:['坠石惊涛','脱离像素网格的刚体携带真实质量与动量，切落上方石块即可向深池借势兴浪。',
    '从高处切落一块石头，让它砸入水、油或液氮池。','灵巧的一次切割，能向深水借来多大声响？'],
};
export const COMPENDIUM:readonly Discovery[]=Object.entries(entries).map(([k,[name,principle,tip,clue]])=>({
  id:k as DiscoveryId,category:k[0] as Category,name,principle,tip,clue,
}));
type RecordData={at:number;mode:string};
type Save={unlocked:Partial<Record<DiscoveryId,RecordData>>;bossDefeated:boolean};
type StorageLike=Pick<Storage,'getItem'|'setItem'>;
function local():StorageLike|undefined { try{return globalThis.localStorage;} catch{return undefined;} }
const byId=new Map(COMPENDIUM.map(entry=>[entry.id,entry]));
export class Compendium {
  private state:Save={unlocked:{},bossDefeated:false};
  private listeners=new Set<(entry:Discovery)=>void>();
  constructor(private storage:StorageLike|undefined=local()){
    try {
      const v=JSON.parse(storage?.getItem(BOOK_KEY)??'null');
      if (!v || typeof v.unlocked!=='object' || v.unlocked===null) return;
      for(const [id] of byId) {
        const u=v.unlocked[id];
        if(u && typeof u.mode==='string' && u.mode && Number.isFinite(u.at) && u.at>=0)
          this.state.unlocked[id]={at:u.at,mode:u.mode.slice(0,64)};
      }
      this.state.bossDefeated=v.bossDefeated===true||this.has('D09');
    } catch { /* Storage may be private, corrupt, or disabled. Keep play fully local. */ }
  }
  get count(){return Object.keys(this.state.unlocked).length;}
  get bossDefeated(){return this.state.bossDefeated;}
  has(id:DiscoveryId){return Object.hasOwn(this.state.unlocked,id);}
  snapshot():Save {return JSON.parse(JSON.stringify(this.state));}
  record(id:DiscoveryId,mode:string){
    const entry=byId.get(id);
    if(!entry||this.has(id)||!mode) return false;
    this.state.unlocked[id]={at:Date.now(),mode:mode.slice(0,64)};
    if(id==='D09') this.state.bossDefeated=true;
    try {this.storage?.setItem(BOOK_KEY,JSON.stringify(this.state));} catch { /* Full/blocked storage: keep RAM. */ }
    for(const listen of this.listeners) listen(entry);
    return true;
  }
  subscribe(fn:(e:Discovery)=>void){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
}

const test=require('node:test');
const a=require('node:assert/strict');
const lore=require('../.test-build/lore/LoreData');
const {LoreDirector}=require('../.test-build/lore/LoreDirector');
const {LoreArchive,LORE_ARCHIVE_KEY}=require('../.test-build/lore/LoreArchive');
const {deathEpitaphId,deathEpitaph}=require('../.test-build/lore/DeathEpitaph');
const {artifactInscription}=require('../.test-build/lore/ArtifactInscription');
const {COMPENDIUM}=require('../.test-build/progression/Compendium');
const {LoreOverlay}=require('../.test-build/ui/LoreOverlay');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {nearLandmarkPlaque}=require('../.test-build/lore/LandmarkPlaque');
const {BIOME_IDS}=require('../.test-build/gameplay/Biomes');

const get=(source,keys)=>keys.map(k=>source[k]);
const supplied=['D11','D12','T01','T02','T03','T05','T08','F01','F02','F04','L02','L04','D01','D09'];
const fingerprint=values=>{
 let h=0xcbf29ce484222325n,s=JSON.stringify(values);
 for(let i=0;i<s.length;i++)h=BigInt.asUintN(64,(h^BigInt(s.charCodeAt(i)))*0x100000001b3n);
 return h.toString(16).padStart(16,'0');
};
test('10C all 72 approved copy literals match the attachment without normalization',()=>{
 const groups=[
  get(lore.BIOME_EPIGRAPHS,['START',...BIOME_IDS]),
  get(lore.GRADIENT_WHISPERS,['TEMP_BOILING','OXYGEN_THIN','PRESSURE_HIGH']),
  [...get(lore.ABYSS_WHISPERS,['DEPTH_5','DEPTH_6','DEPTH_7','DEPTH_8']),...lore.ABYSS_WHISPERS.DEPTH_9_PLUS],
  BIOME_IDS.flatMap(id=>[lore.LANDMARK_PLAQUES[id].title,lore.LANDMARK_PLAQUES[id].body]),
  get(lore.BOSS_LORE,['PHASE_1','PHASE_2','PHASE_3','ENDING_CORE','ENDING_ABYSS']),
  get(lore.ARTIFACT_INSCRIPTIONS,[
   'THERMITE_LANCE','CRYO_JET','TAR_WEB','ETHER_BOMB','MUD_GLOB','PRISM_BEAM','MINING_LASER',
   'ARC_LIGHTNING','PRESSURE_WATER','TNT','CURSED_WAND','REFORGED_WAND']),
  get(lore.DEATH_EPITAPHS,[
   'STRUCTURAL_COLLAPSE','RIGID_CRUSH','FIRE_BURN','BACKDRAFT','ELECTROCUTION','HYPOXIA_ACID',
   'THERMAL_CONDUCTION','BRITTLE_FALL','REFRACTION_BEAM','SELF_BLAST','BOSS_CRUCIBLE','DEFAULT']),
  get(lore.COMPENDIUM_MARGINALIA,supplied),
 ];
 const expected=['87f960c6b38ead91','5edaee7005cbb823','6d3dd1c52180c9ef','3dd076d17c919d66',
  '45bd946e20a1bd48','b42662dbc96ed722','328aacab4e371a8d','a2305b60b09c0a20'];
 a.deepEqual(groups.map(fingerprint),expected);
 a.equal(fingerprint(groups),'520af76b7965a60f');
 a.deepEqual(Object.values(lore).map(o=>Object.keys(o).length),[7,3,5,6,5,12,12,44]);
 const ids=COMPENDIUM.map(e=>e.id).sort();
 a.deepEqual(ids,Object.keys(lore.COMPENDIUM_MARGINALIA).sort());
 a.equal(new Set(ids).size,44);
 for(const [id,text] of Object.entries(lore.COMPENDIUM_MARGINALIA)){
  a.ok(text.trim());
  if(!supplied.includes(id)){
   const n=text.match(/\p{Script=Han}/gu)?.length;
   a.ok(n>=15&&n<=34,id);
  }
 }
 a.doesNotMatch(JSON.stringify(lore),/命运的齿轮|古老的暗影/);
});

const consume=d=>{const out=[];for(let e=d.next();e;e=d.next())out.push(e);return out;};
test('10C exact depth thresholds, deterministic abyss rotation and one appearance per depth',()=>{
 const d=new LoreDirector();d.startRun('VALVE-014');d.enter('MINES',1);
 a.deepEqual(consume(d).map(e=>e.id),['START','MINES']);
 d.sample(89.99,.451,1.999);a.equal(d.next(),undefined);
 d.sample(90,.45,2);d.sample(151,.28,2.9);
 a.deepEqual(consume(d).map(e=>e.id),['TEMP_BOILING','OXYGEN_THIN','PRESSURE_HIGH']);
 const texts=[];
 for(let depth=5;depth<=12;depth++){
  d.enter('FOUNDRY',depth);
  const event=consume(d).find(e=>e.kind==='abyss');
  a.equal(event.id,'DEPTH_'+depth);
  if(depth<9)a.equal(event.text,lore.ABYSS_WHISPERS[event.id]);
  else texts.push(event.text);
  d.enter('FOUNDRY',depth);a.equal(d.next(),undefined);
 }
 a.equal(texts[0],texts[3]);a.equal(new Set(texts.slice(0,3)).size,3);
 d.startRun('VALVE-014');d.enter('MINES',1);a.equal(d.next(),undefined);
 d.sample(90,1,1);a.equal(d.next().id,'TEMP_BOILING');
 for(let phase=1;phase<=3;phase++){
  d.bossPhase(phase);a.equal(d.next().id,'PHASE_'+phase);
  d.bossPhase(phase);a.equal(d.next(),undefined);
 }
 d.ending('abyss');d.enter('CORROSIVE',5);
 a.equal(d.next().id,'ENDING_ABYSS');
 d.ending('core');a.equal(d.next().id,'ENDING_CORE');
});

test('10C plaque read archive survives reload; corrupt or blocked saves cannot stop play',()=>{
 const ls=new Map(),store={getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)};
 const ac=new LoreArchive(store);let events=0;
 ac.subscribe(()=>events++);
 a.equal(ac.read('CRYSTAL_HALL'),true);
 a.equal(ac.read('CRYSTAL_HALL'),false);
 a.equal(ac.read('unknown'),false);
 a.equal(events,1);a.ok(ls.has(LORE_ARCHIVE_KEY));
 a.ok(new LoreArchive(store).has('CRYSTAL_HALL'));
 ls.set(LORE_ARCHIVE_KEY,'{broken');a.equal(new LoreArchive(store).count,0);
 const deny=()=>{throw Error('blocked');};const local=new LoreArchive({getItem:deny,setItem:deny});
 a.equal(local.read('MINES'),true);a.equal(local.count,1);
});

test('10C every biome has a reachable plaque, located away from competing E interactions',()=>{
 const sim=new SimulationEngine(32,32);
 for(const biome of BIOME_IDS){
  const tower=generateMacroTower(sim,'GRAMMAR-BLIND-9',1,biome,[],true);
  const p=tower.plaque,l=tower.landmark;
  a.equal(tower.validation.valid,true);a.ok(p,biome);
  a.equal(p.biome,biome);
  a.ok(p.x>=l.x&&p.x<l.x+l.width&&p.y>=l.y&&p.y<l.y+l.height,biome);
  a.ok([tower.spawn,tower.exit,...tower.chests].every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=38),biome);
  a.equal(nearLandmarkPlaque(p,p.x+23.99,p.y),true);
  a.equal(nearLandmarkPlaque(p,p.x+24,p.y),false);
 }
});

test('10C actual lethal source wins over old notes and gear origin wins over a spell alias',()=>{
 a.equal(deathEpitaphId('结构坍塌',['身旁发生爆燃']),'STRUCTURAL_COLLAPSE');
 a.equal(deathEpitaphId('刚体砸击',['消防回燃']),'RIGID_CRUSH');
 a.equal(deathEpitaphId('电击',['消防回燃']),'ELECTROCUTION');
 a.equal(deathEpitaphId('油泥怪',['结构坍塌']),'DEFAULT');
 a.equal(deathEpitaph('晶石折射光束'),lore.DEATH_EPITAPHS.REFRACTION_BEAM);
 a.equal(artifactInscription({origin:'CURSED_WAND',projectile:'MINING_LASER'},'CRYO_JET'),
  lore.ARTIFACT_INSCRIPTIONS.CURSED_WAND);
 a.equal(artifactInscription({projectile:'CHAIN_LIGHTNING'}),lore.ARTIFACT_INSCRIPTIONS.ARC_LIGHTNING);
 a.equal(artifactInscription({projectile:'FIREBALL',amplifier:'HIGH_PRESSURE'}),
  lore.ARTIFACT_INSCRIPTIONS.PRESSURE_WATER);
 a.equal(artifactInscription({projectile:'FIREBALL'},'POWDER_PACK'),lore.ARTIFACT_INSCRIPTIONS.TNT);
});

test('10C overlay is inert and observes the exact fade timetable',()=>{
 class Node {
  constructor(){this.style={};this.dataset={};this.children=[];this.attrs={};}
  appendChild(n){this.children.push(n);}
  setAttribute(k,v){this.attrs[k]=v;}
 }
 const host=new Node();host.ownerDocument={createElement:()=>new Node()};
 const overlay=new LoreOverlay(host),d=new LoreDirector();
 d.startRun('NOTE');d.enter('MINES',1);overlay.entrance(true,false,0);overlay.tick(d,0);
 const [root]=host.children,[top,card]=root.children,[entry,note,hint]=top.children;
 a.equal(root.style.pointerEvents,'none');a.equal(note.hidden,false);a.equal(entry.hidden,false);
 overlay.entrance(true,false,2999);overlay.tick(d,2999);a.equal(note.hidden,false);a.equal(entry.hidden,false);
 overlay.entrance(true,false,3000);overlay.tick(d,3000);a.equal(note.hidden,true);a.equal(entry.hidden,true);
 overlay.prompt(true);a.equal(hint.hidden,false);
 overlay.openPlaque('title','body');a.equal(card.hidden,false);a.equal(hint.hidden,true);
 overlay.tick(d,10000);a.equal(note.hidden,true);
 overlay.closePlaque();a.equal(card.hidden,true);overlay.tick(d,10001);a.equal(note.hidden,false);
 d.sample(91,1,1);
 overlay.tick(d,13901);a.equal(note.dataset.kind,'gradient');
 overlay.tick(d,18400);a.equal(note.hidden,false);
 overlay.tick(d,18401);a.equal(note.hidden,true);
});

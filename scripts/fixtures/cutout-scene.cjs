// Original vectors for offline regression; this is not an output from a live AI model.
module.exports = function cutoutScene(duration = 30, width = 1000, height = 1777.778) {
  const ground = height * .4
  const transform = (x=0,y=0) => ({x,y,scaleX:1,scaleY:1,rotation:0,anchorX:0,anchorY:0,opacity:1,reveal:1})
  const layer = (id,name,kind,x,y,w,h,fill,extra={}) => ({id,name,parentId:'world',shape:{kind,width:w,height:h,fill,stroke:'#34392b',strokeWidth:3,text:'',fontSize:40,points:[]},transform:transform(x,y),mask:null,tracks:[],...extra})
  const track=(property,from,to,a,b)=>({property,keys:[{time:from,value:a,easing:'smooth'},{time:to,value:b,easing:'smooth'}]})
  const world=layer('world','Kamera / dunia','group',0,0,0,0,'transparent',{parentId:null})
  world.tracks=[track('scaleX',0,duration,1,1.04),track('scaleY',0,duration,1,1.04)]
  const soil=layer('soil','Penampang tanah','rect',0,ground,width,height-ground,'#896448')
  const tree=layer('tree','Pohon','group',width*.5,ground,0,0,'transparent')
  const stem=layer('stem','Batang','rect',-15,-160,30,160,'#8a5f32',{parentId:'tree'})
  const leaves=layer('leaves','Daun','ellipse',-100,-310,200,180,'#86b859',{parentId:'tree'})
  leaves.transform.anchorX=100;leaves.transform.anchorY=170;leaves.transform.x=0;leaves.transform.y=-140
  leaves.tracks=[{property:'rotation',keys:[{time:0,value:-3,easing:'smooth'},{time:duration*.5,value:3,easing:'smooth'},{time:duration,value:-3,easing:'smooth'}]}]
  const root=layer('root','Akar utama','path',width*.5,ground,0,0,'transparent')
  root.shape.points=[{x:0,y:0},{x:-12,y:80},{x:10,y:170},{x:2,y:280},{x:-15,y:400}];root.shape.stroke='#f0dfad';root.shape.strokeWidth=9
  root.tracks=[track('reveal',0,duration*.7,0,1)]
  const branch=layer('branch','Cabang akar','path',width*.5+2,ground+280,0,0,'transparent')
  branch.shape.points=[{x:0,y:0},{x:60,y:50},{x:95,y:100},{x:135,y:120}];branch.shape.stroke='#f0dfad';branch.shape.strokeWidth=5
  branch.tracks=[track('reveal',duration*.55,duration*.9,0,1)]
  const title=layer('title','Judul','text',65,70,870,120,'#263c36',{parentId:null});title.shape.text='Bagaimana akar tumbuh?';title.shape.fontSize=58;title.shape.stroke='transparent'
  const label=layer('label','Label proses','text',65,ground+470,870,90,'#fff2d5',{parentId:null});label.shape.text='Ilustrasi penampang';label.shape.stroke='transparent'
  return {version:1,title:'Akar di dalam tanah',width,height,duration,background:'#a6d9e8',layers:[world,soil,tree,stem,leaves,
    layer('rock1','Batu kiri','ellipse',width*.24,ground+100,110,70,'#b4afa4'),layer('rock2','Batu kanan','ellipse',width*.64,ground+240,130,85,'#b4afa4'),root,branch,title,label]}
}

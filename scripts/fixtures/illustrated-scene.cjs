// Hand-authored capability/regression fixture, not a live model result or a reconstruction of reference footage.
module.exports = function illustratedScene(duration=18.3,width=1000,height=1777.778) {
  const transform=(x=0,y=0)=>({x,y,scaleX:1,scaleY:1,rotation:0,anchorX:0,anchorY:0,opacity:1,reveal:1})
  const el=(kind,x,y,w,h,fill,path=[],stroke='transparent',strokeWidth=0)=>({kind,x,y,width:w,height:h,fill,stroke,strokeWidth,path})
  const rect=(x,y,w,h,c)=>el('rect',x,y,w,h,c)
  const oval=(x,y,w,h,c)=>el('ellipse',x,y,w,h,c)
  const path=(x,y,c,commands,stroke='transparent',sw=0)=>el('path',x,y,0,0,c,commands.map(([op,...values])=>({op,values})),stroke,sw)
  const layer=(id,name,parentId,x,y,elements)=>({id,name,parentId,transform:transform(x,y),mask:null,tracks:[],shape:{kind:elements?'drawing':'group',width:0,height:0,fill:'transparent',stroke:'transparent',strokeWidth:0,text:'',fontSize:40,points:[],...(elements?{elements}:{})}})
  const key=(property,a,b)=>({property,keys:[{time:0,value:a,easing:'smooth'},{time:duration*.5,value:b,easing:'smooth'},{time:duration,value:a,easing:'smooth'}]})
  const world=layer('world','Kamera dunia',null,0,0)
  const sky=layer('sky','Awan dan pesisir','world',0,0,[
    oval(90,180,240,90,'#f7f5ea'),oval(160,150,120,95,'#f7f5ea'),oval(690,240,210,75,'#f7f5ea'),
    path(0,600,'#a9c8bd',[['M',0,70],['Q',150,-50,300,60],['Q',430,-80,610,60],['Q',850,-40,1000,50],['L',1000,210],['L',0,210],['Z']])
  ])
  const sea=layer('sea','Laut dan gelombang','world',0,740,[
    rect(0,0,1000,650,'#69afc8'),rect(0,80,1000,570,'#4b97b7'),
    path(0,120,'transparent',[['M',40,0],['Q',150,22,260,0],['M',650,35],['Q',770,58,910,35],['M',340,180],['Q',440,200,570,180]],'#b2dbe2',8),
    path(0,300,'transparent',[['M',20,0],['Q',100,20,200,0],['M',650,120],['Q',780,140,940,120]],'#82bfd2',8)
  ])
  const pier=layer('pier','Dermaga kayu','world',0,1150,[
    rect(60,30,38,240,'#735141'),rect(360,30,38,240,'#735141'),rect(0,0,440,60,'#b98356'),rect(0,50,440,22,'#916344'),
    path(0,0,'transparent',[['M',10,10],['L',425,10],['M',130,0],['L',130,50],['M',280,0],['L',280,50]],'#cf9a6c',5)
  ])
  const person=layer('person','Pemandu ilustrasi','world',210,1140)
  const legs=layer('legs','Celana dan sepatu','person',0,-150,[
    rect(-67,0,58,134,'#3b5065'),rect(7,0,58,134,'#475d70'),oval(-78,112,82,40,'#283d4c'),oval(0,112,82,40,'#283d4c'),rect(-76,142,76,8,'#f5eee0'),rect(2,142,78,8,'#f5eee0')
  ])
  const body=layer('body','Pakaian dan tangan','person',0,-340,[
    path(0,0,'#ddaa3f',[['M',-65,0],['Q',-125,5,-135,80],['L',-106,90],['L',-86,45],['L',-84,190],['Q',0,215,84,190],['L',86,45],['L',105,90],['L',135,80],['Q',120,5,65,0],['Z']]),
    oval(-135,76,30,50,'#e9bd90'),oval(105,76,30,50,'#e9bd90'),
    path(0,0,'#efc45f',[['M',-55,2],['Q',0,22,55,2],['L',55,178],['Q',0,195,-55,178],['Z']]),
    oval(-18,46,36,40,'#f6df9c'),oval(24,112,19,20,'#f6df9c'),oval(-48,140,16,17,'#f6df9c')
  ])
  const head=layer('head','Wajah dan rambut','person',0,-445,[
    oval(-112,-130,224,225,'#433b35'),oval(-124,-30,32,48,'#e6b68b'),oval(92,-30,32,48,'#e6b68b'),oval(-106,-112,212,216,'#f0cba0'),
    path(0,0,'#433b35',[['M',-105,-35],['C',-128,-135,-20,-175,45,-138],['C',80,-130,115,-92,105,-30],['L',88,-55],['Q',64,-94,30,-90],['Q',-20,-65,-75,-86],['Q',-98,-68,-105,-35],['Z']]),
    path(0,0,'#56483d',[['M',-84,-108],['Q',-24,-162,54,-116],['Q',-4,-140,-53,-96],['Z']]),
    oval(-63,-25,19,25,'#3e3934'),oval(43,-25,19,25,'#3e3934'),oval(-60,-23,6,7,'#fff8ec'),oval(46,-23,6,7,'#fff8ec'),
    path(0,0,'transparent',[['M',-65,-45],['Q',-52,-52,-37,-45],['M',38,-45],['Q',54,-51,67,-42]],'#433b35',7),
    oval(-8,0,18,17,'#e5b389'),oval(-86,14,31,15,'#edb494'),oval(56,14,31,15,'#edb494'),
    path(0,0,'#a55f50',[['M',-30,36],['Q',0,65,30,36],['Q',0,80,-30,36],['Z']]),
    path(0,0,'#fff8ec',[['M',-22,39],['Q',0,49,22,39],['L',17,47],['Q',0,54,-17,47],['Z']])
  ])
  head.tracks=[key('rotation',-2,2)]
  const ship=layer('ship','Kapal kargo berilustrasi','world',450,620,[
    oval(-15,235,535,40,'#3c83a3'),rect(40,60,355,130,'#f5eee0'),rect(285,5,115,65,'#f5eee0'),rect(300,-14,83,22,'#425969'),
    rect(64,90,56,48,'#cb7455'),rect(125,90,56,48,'#e2b454'),rect(186,90,56,48,'#5d9186'),rect(64,142,56,45,'#b95f47'),rect(125,142,56,45,'#cc8c4f'),rect(186,142,56,45,'#507c74'),
    rect(300,25,21,24,'#86b7c6'),rect(332,25,21,24,'#86b7c6'),rect(364,25,21,24,'#86b7c6'),
    path(0,0,'#bf5c48',[['M',0,180],['L',490,150],['L',450,240],['Q',210,275,45,238],['Z']]),
    path(0,0,'#813f38',[['M',20,215],['Q',260,242,465,204],['L',450,240],['Q',210,275,45,238],['Z']]),
    path(0,0,'transparent',[['M',14,180],['L',480,152]],'#f2d9b0',8),oval(397,180,23,24,'#f0cf8d')
  ])
  ship.tracks=[key('y',620,632)]
  return {version:1,title:'Ilustrasi pemandu dan kapal',width,height,duration,background:'#d2e8eb',layers:[world,sky,sea,pier,person,legs,body,head,ship]}
}

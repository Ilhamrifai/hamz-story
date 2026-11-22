module.exports = {
  title: 'Diorama kubus',
  guide: '0–2 detik: kamera mengorbit kubus biru; panel angka bergeser. Narasi baru menentukan ceritanya.',
  html: '<div class="label">CERITA KAMU</div><div class="accent"></div>',
  css: '#stage{background:#eff3f8}#stage canvas{position:absolute;inset:0}#stage .label{position:absolute;z-index:2;top:8%;left:8%;font:bold 64px sans-serif;color:#182f4b}#stage .accent{position:absolute;z-index:2;left:8%;top:18%;width:180px;height:12px;background:#e46739}',
  code: `const scene = new THREE.Scene(); scene.background = new THREE.Color('#eff3f8');
const camera = new THREE.PerspectiveCamera(40,w/h,0.1,100);
const renderer = new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(w,h);root.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff,0x546985,2.2));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(3,5,4);scene.add(light);
const cube=new THREE.Mesh(new THREE.BoxGeometry(1.8,1.8,1.8),new THREE.MeshStandardMaterial({color:0x3e8dbf,roughness:.55}));cube.position.y=.9;scene.add(cube);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(30,30),new THREE.MeshStandardMaterial({color:0xe1e8ee}));floor.rotation.x=-Math.PI/2;scene.add(floor);
const timeline=gsap.timeline({paused:true});timeline.fromTo(root.querySelector('.accent'),{x:0},{x:200,duration:duration,ease:'none',immediateRender:false},0);
return t=>{timeline.seek(t,false);cube.rotation.y=t*.5;camera.position.set(Math.sin(t*.4)*6,3.5,Math.cos(t*.4)*6);camera.lookAt(0,.8,0);renderer.render(scene,camera);};`
}

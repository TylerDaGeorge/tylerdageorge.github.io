// Parametric web representation based on measured CET_Assembly.glb components.
// Braked caster, laminate worksurface, and lower shelf meshes extracted from CAD 000031, 000025, and 000038.
// SolidWorks remains the manufacturing source of truth.
(async()=>{
 const host=document.getElementById('cet-3d');if(!host)return;
 const status=document.getElementById('cet-preview-status');
 try{
 const THREE=await import('https://esm.sh/three@0.160.1');
 const {OrbitControls}=await import('https://esm.sh/three@0.160.1/examples/jsm/controls/OrbitControls.js');
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xf5f7fa);
 const camera=new THREE.PerspectiveCamera(35,1,.1,500);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 host.appendChild(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xffffff,0xaab3be,2.1));
 const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(40,75,50);scene.add(light);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=35;controls.maxDistance=260;
 const assembly=new THREE.Group();scene.add(assembly);
 const inchesPerMeter=1/.0254, casterHeight=4.997, laminateThickness=1.25;
 let components=null,componentsLoading=true,blackTopMaterial=null;
 // Load small, isolated CAD components once; base steel remains available if loading fails.
 import('https://esm.sh/three@0.160.1/examples/jsm/loaders/GLTFLoader.js')
   .then(({GLTFLoader})=>new GLTFLoader().loadAsync('/assets/models/cet-preview-components.glb'))
   .then(gltf=>{
    const caster=gltf.scene.getObjectByName('BrakedCaster'),top=gltf.scene.getObjectByName('LaminateTop');
    const shelfPan=gltf.scene.getObjectByName('ShelfPan'),shelfRail=gltf.scene.getObjectByName('ShelfRail');
    if(!caster||!top||!shelfPan||!shelfRail)throw Error('Missing CAD preview components');
    blackTopMaterial=top.material.clone();blackTopMaterial.color.setHex(0x202225);
    components={caster,top,shelfPan,shelfRail};
   }).catch(err=>console.warn('CET CAD components unavailable:',err))
   .finally(()=>{componentsLoading=false;build()});
 const cadPart=(source,x,y,z,sx=1,sz=1,rotation=0,materialOverride=null)=>{
   const group=new THREE.Group(),mesh=source.clone(true);
   if(materialOverride)mesh.material=materialOverride;
   group.add(mesh);group.scale.set(inchesPerMeter*sx,inchesPerMeter,inchesPerMeter*sz);
   group.position.set(x,y,z);group.rotation.y=rotation;group.userData.cadPart=true;
   assembly.add(group);
 };
 // World-space engineering dimensions rotate with the table.
 const dimensions=new THREE.Group();scene.add(dimensions);
 const dimLineMat=new THREE.LineBasicMaterial({color:0x2563eb,depthTest:false});
 const dimensionToggle=document.getElementById('cet-show-dimensions');
 if(dimensionToggle)dimensionToggle.addEventListener('change',()=>{dimensions.visible=dimensionToggle.checked});
 const line=(a,b)=>{const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a),new THREE.Vector3(...b)]);const mesh=new THREE.Line(geometry,dimLineMat);mesh.renderOrder=50;dimensions.add(mesh)};
 const label=(value,p)=>{const canvas=document.createElement('canvas');canvas.width=256;canvas.height=80;const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(255,255,255,.94)';ctx.fillRect(0,0,256,80);ctx.fillStyle='#1d4ed8';ctx.font='bold 36px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(value,128,40);const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));sprite.position.set(...p);sprite.scale.set(10,3.125,1);sprite.renderOrder=60;dimensions.add(sprite)};
 const ticks=(p,axis)=>{const size=.8;const a=[...p],b=[...p];if(axis==='x'){a[2]-=size;b[2]+=size}else if(axis==='z'){a[0]-=size;b[0]+=size}else{a[0]-=size;b[0]+=size}line(a,b)};
 const rebuildDimensions=(W,D,H)=>{
  for(const o of dimensions.children){o.geometry?.dispose();if(o.isSprite){o.material.map?.dispose();o.material.dispose();}}
  dimensions.clear();
  // Rear top edge, offset away from the table, for overall width.
  const rear=-D/2-5, yTop=2;
  line([-W/2,0,-D/2],[-W/2,yTop,rear]);
  line([W/2,0,-D/2],[W/2,yTop,rear]);
  line([-W/2,yTop,rear],[W/2,yTop,rear]);
  ticks([-W/2,yTop,rear],'x');ticks([W/2,yTop,rear],'x');
  label('W '+W+'″',[0,yTop+1.8,rear]);
  // Right-hand side, parallel to depth.
  const right=W/2+5;
  line([W/2,0,-D/2],[right,0,-D/2]);
  line([W/2,0,D/2],[right,0,D/2]);
  line([right,0,-D/2],[right,0,D/2]);
  ticks([right,0,-D/2],'z');ticks([right,0,D/2],'z');
  label('D '+D+'″',[right+1.6,1,0]);
  // Front-left vertical dimension, from floor to finished top.
  const left=-W/2-5,front=D/2+1.5;
  line([-W/2,0,D/2],[left,0,front]);
  line([-W/2,-H,D/2],[left,-H,front]);
  line([left,0,front],[left,-H,front]);
  ticks([left,0,front],'y');ticks([left,-H,front],'y');
  label('H '+H+'″',[left-1.8,-H/2,front]);
  dimensions.visible=dimensionToggle?dimensionToggle.checked:true;
 };
 const steel=new THREE.MeshStandardMaterial({color:0xc6cdd2,metalness:.68,roughness:.29,side:THREE.DoubleSide});
 const dark=new THREE.MeshStandardMaterial({color:0x747e87,metalness:.5,roughness:.4});
 const add=(w,h,d,x,y,z,mat=steel)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.position.set(x,y,z);assembly.add(o);return o};
 const cylinders=(x,z,y)=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,1.2,10),dark);o.position.set(x,y,z);assembly.add(o)};
 function build(){
  for(const o of assembly.children){
   if(!o.userData.cadPart){o.geometry?.dispose();if(o.material!==steel&&o.material!==dark){o.material?.map?.dispose();o.material?.dispose();}}
  }
  assembly.clear();
  const W=+document.getElementById('cet-width').value,D=+document.getElementById('cet-depth').value,H=+document.getElementById('cet-height').value;
  const surface=document.getElementById('cet-type').value,LT=surface.includes('LT-'),PT=surface==='PT';
  const black=LT&&surface.endsWith('-BLK'),SSTL=!LT&&document.getElementById('cet-material').value==='SSTL';
  const accessories=document.getElementById('cet-accessories').value;
  const casters=['CASTERS','BOTH'].includes(accessories),shelf=['SHELF','BOTH'].includes(accessories);
  if((LT||casters||shelf)&&!components){
   renderer.domElement.hidden=true;dimensions.visible=false;status.hidden=false;
   status.textContent=componentsLoading?'Loading selected 3D model…':'Selected 3D model unavailable. You can still configure your table and request a quote.';
   return;
  }
  renderer.domElement.hidden=false;status.hidden=true;
  steel.color.setHex(SSTL?0xd4dbe0:0xc6cdd2);
  const top=0,bottom=-H,inset=LT?1:0,lx=W/2-3.048-inset,lz=D/2-3-inset;
  // The laminate CAD top is 72 × 30 × 1.25 in. Stretch only the horizontal axes.
  if(LT)cadPart(components.top,0,0,0,W/72,D/30,0,black?blackTopMaterial:null);
  else{
   add(W,.12,D,0,top-.06,0);
   for(const sign of [-1,1]){add(W,1.9,.12,0,-1.01,sign*(D/2-.06));add(.12,1.9,D,sign*(W/2-.06),-1.01,0)}
  }
  // Laminate frame is inset one inch compared to stainless and has no intermediate top braces in CAD 000025.
  const frameCenter=LT?-laminateThickness-1:-1.1;
  for(const z of [-D/2+1.05+inset,D/2-1.05-inset])add(W-.1-inset*2,2,2,0,frameCenter,z);
  for(const x of [-W/2+1.05+inset,W/2-1.05-inset])add(2,2,D-4.1-inset*2,x,frameCenter,0);
  // Caster mounting height stays fixed; the leg tubing changes to maintain finished table height.
  const legTop=LT?-laminateThickness:-.05;
  const legBottom=casters?bottom+casterHeight+.048:bottom+1.1;
  for(const x of [-lx,lx])for(const z of [-lz,lz]){
   add(2,Math.max(.1,legTop-legBottom),2,x,(legTop+legBottom)/2,z);
   if(casters){
    add(1.938,.048,1.938,x,bottom+casterHeight+.024,z);
    cadPart(components.caster,x,bottom+casterHeight,z,1,1,z>0?Math.PI:0);
   }else{
    add(2,1.6,2,x,bottom+1.6,z,dark);
    cylinders(x,z,bottom+.6);
   }
  }
  if(shelf){
   // CAD 000038: 64 × 26 pan, 2.098-inch folded flanges, two 2 × 2 rails.
   // Fit the pan and rails between the legs; laminate legs are inset an extra inch.
   // Hold the shelf top 12 inches above the finished floor for both foot types and heights.
   const shelfW=Math.max(.1,W-8-2*inset),shelfD=Math.max(.1,D-4-2*inset),shelfY=bottom+12;
   cadPart(components.shelfPan,0,shelfY,0,shelfW/64,shelfD/26,0,steel);
   for(const z of [-lz,lz])cadPart(components.shelfRail,0,shelfY,z,Math.max(.1,shelfW-.0956)/63.9044,1,z>0?Math.PI:0,steel);
  }
  if(!LT){
   const count=Math.max(0,Math.floor((W-12)/12));
   for(let i=0;i<count;i++){const x=(i-(count-1)/2)*12;add(2.16,1,D-.05,x,-.55,0)}
  }
  // Efficient visual perforations: shader-like circular dots on a thin plane,
  // rather than thousands of costly 3D boolean cutouts.
  if(PT){
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
   const ctx=canvas.getContext('2d');ctx.clearRect(0,0,512,256);
   ctx.fillStyle='#68747d';
   const nx=Math.max(1,Math.floor((W-6)/.5)),nz=Math.max(1,Math.floor((D-6)/.5));
   // Use a bounded texture grid for interactive performance.
   const sx=512/nx,sz=256/nz;
   for(let ix=0;ix<nx;ix++)for(let iz=0;iz<nz;iz++){
    ctx.beginPath();ctx.arc((ix+.5)*sx,(iz+.5)*sz,Math.max(.25,Math.min(sx,sz)*.22),0,Math.PI*2);ctx.fill();
   }
   const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
   const dots=new THREE.Mesh(new THREE.PlaneGeometry(W-6,D-6),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
   dots.rotation.x=-Math.PI/2;dots.position.y=.012;assembly.add(dots);
  }
  rebuildDimensions(W,D,H);
  camera.position.set(W*.9,H*.95,D*1.65+30);controls.target.set(0,-H*.4,0);controls.update();
 }
 const resize=()=>{const w=host.clientWidth,h=Math.max(300,Math.min(530,w*.63));renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()};
 new ResizeObserver(resize).observe(host);
 ['cet-width','cet-depth','cet-height','cet-type','cet-material','cet-accessories'].forEach(id=>document.getElementById(id)?.addEventListener('change',build));
 build();resize();
 let active=true;const observer=new IntersectionObserver(es=>{active=es[0]?.isIntersecting??true});observer.observe(host);
 function animate(){requestAnimationFrame(animate);if(active){controls.update();renderer.render(scene,camera)}}animate();
 }catch(err){host.querySelector('canvas')?.remove();status.hidden=false;status.textContent='3D preview is unavailable on this device. You can still configure your table and request a quote.';document.getElementById('cet-show-dimensions').disabled=true;console.warn('CET 3D preview unavailable:',err)}
})();
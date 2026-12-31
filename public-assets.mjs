// Allowlist shared by the local office and the public, static walkthrough.
const files={'/language.js':'language.js','/':'index.html','/office.css':'office.css','/room.js':'room.js','/three.module.js':'node_modules/three/build/three.module.js','/three.core.js':'node_modules/three/build/three.core.js'}
for(const code of 'en zh-TW ja ko es pt-BR fr de nl pl ar he'.split(' '))files['/locales/'+code+'.json']='locales/'+code+'.json'
const modules={'/Reflector.js':'objects/Reflector.js','/GLTFLoader.js':'loaders/GLTFLoader.js','/utils/BufferGeometryUtils.js':'utils/BufferGeometryUtils.js','/SkeletonUtils.js':'utils/SkeletonUtils.js'}
const types={css:'text/css;charset=utf-8',wav:'audio/wav',json:'application/json',glb:'model/gltf-binary',gltf:'model/gltf+json',jpg:'image/jpeg',bin:'application/octet-stream'}
for(const f of ["herringbone_parquetDiffuse.jpg","herringbone_parquetnor_gl.jpg","terrazzo_tilesDiffuse.jpg","terrazzo_tilesnor_gl.jpg","white_oak_veneerDiffuse.jpg","white_oak_veneernor_gl.jpg","manhattan.jpg","view9.jpg","view117.jpg","view28.jpg","view81.jpg","view70.jpg","view119.jpg","left.glb","right.glb","motion.json"])files['/assets/'+f]='assets/'+f
for(const file of ['work-rules.js','field-tools.js','attachment.js','desk-tools.js','desk-tools.css','theme.css','workbench.css','projects.js','projects.css','dispatch-desk.css','dispatch-desk.js','feedback.js','feedback.css','focus.js','desk-feed.js','dynamics.js','session-state.js','shift.css','coordination.js','social.js','reel.js','office-actions.js','office-actions.css','office-life.js','boot.js','manage.js','manage.css','system.js','system.css','saves.js'])files['/'+file]=file
files['/manage']=files['/park']='manage.html'
files['/qr.js']='node_modules/qrcode-generator/dist/qrcode.mjs'
files['/performance.js']='performance.js'
files['/view-input.js']='view-input.js'
files['/welcome.js']='welcome.js'
files['/wardrobe.js']='wardrobe.js'
for(const f of ['portrait-man.glb', 'portrait-woman.glb', 'office-profiles.bin', 'driver.glb','driver.jpg','driverNormal.jpg','driverBrow.jpg','driverHair.jpg','driverEye.jpg','driverIris.jpg', 'office-wardrobe.bin'])files['/assets/'+f]='assets/'+f
for(const file of ['personnel.js','company.js','director.js','premises.js','immersion.js','atrium.js','gallery.js','tube.js','spiral.js','tower-lift.js','interiors.js','circulation.js','behavior.js','workspace-props.js','penthouse.js','broadcast.js','voice-input.js','voice-pcm.js'])files['/'+file]=file
files['/task-panel.js']='task-panel.js'
files['/office-talk.js']='office-talk.js'
files['/studio-tools.js']='studio-tools.js'
files['/hands.js']='hands.js'
files['/rig.js']='rig.js'
files['/portraits.js']='portraits.js'
files['/male-hair.js']='male-hair.js'
files['/male-ears.js']='male-ears.js'
files['/keyboards.js']='keyboards.js'
files['/firearms.js']='firearms.js'
for(const name of ['latin','hans','display','song'])files['/fonts/'+name+'.woff2']='fonts/'+name+'.woff2'
for(const font of ['fraunces','manrope'])files['/'+font+'.woff2']='node_modules/@fontsource-variable/'+font+'/files/'+font+'-latin-wght-normal.woff2'
export {files,modules,types}

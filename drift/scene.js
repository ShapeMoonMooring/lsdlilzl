const $ = selector => document.querySelector(selector);
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const scenes = [
  ['Ember Valley','#ffac85','#ffe0ac','#ff8854','#fff6cb','#f99763','#ec7247','#cd4931','#a9322a','#762329','#441c26','#201720'],
  ['Misty Peaks','#88b9da','#fbe2ce','#f0b8bd','#fff6eb','#bdacbf','#918fac','#716e94','#494e75','#303658','#1e2344','#10172e'],
  ['Jade Hollow','#86c9bd','#fff1bb','#eaca83','#fffbd5','#b4c490','#86ac80','#548e75','#327467','#225553','#153739','#0c222b']
];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, paused = reduced.matches, time = 0, last = 0, frame;
let w, h, layers, sky, sunX, sunY, radius, pointer = 0, offset = 0;
function randomStream(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}
function surface(height) {
  const sheet = document.createElement('canvas');
  sheet.width = Math.ceil(w * 1.12);
  sheet.height = Math.ceil(height);
  return sheet.getContext('2d');
}
function pine(c,x,y,size,rand) {
  c.beginPath();
  c.moveTo(x,y-size);
  for (const side of [1,-1]) {
    for(let j=1;j<=18;j++){
      const t = (side===1 ? j : 19-j)/20;
      const spread = side*size*t*.21;
      c.lineTo(x+spread*(.68+rand()*.42),y-size*(1-t));
      c.lineTo(x+spread*.42,y-size*(1-t+.045));
    }
    c.lineTo(x,side===1 ? y+2 : y-size);
  }
  c.fill();
}
function mountain(i,color) {
  const rand = randomStream(170+i*997+index*321);
  const top = Math.floor(h*(.18+i*.034));
  const c = surface(h-top);
  c.fillStyle = color;
  const noise = Array.from({length:2048},rand);
  function ridge(x) {
    let n = 0;
    for(let k=4;k<=1024;k*=2){
      const u = (x+1)*k*.85, a = Math.floor(u);
      n += ((noise[a%2048]-.5)*(1-u+a)+(noise[(a+1)%2048]-.5)*(u-a)) * .32/Math.pow(k,.8);
    }
    const valley = [.68,.54,.63,.46,.68,.49,.61][i];
    const slope = x < valley ? .125 : .48;
    return h*(.56+i*.062-Math.abs(x-valley)*slope+n+.021*Math.sin(16*x+i*4+index))-top;
  }
  c.beginPath();
  c.moveTo(0,h);
  for(let x=0;x<=c.canvas.width;x++) c.lineTo(x,ridge(x/w-.06));
  c.lineTo(c.canvas.width,h);
  c.fill();
  if(i>=3){
    for(let x=0;x<c.canvas.width;x+=1+rand()*w*.002){
      const pos=x/w-.06;
      const size=h*(.003+rand()**3*.012)*2**(i-3)*(1+Math.abs(pos-.5));
      pine(c,x,ridge(pos)+size*.12,size,rand);
    }
  }
  return {image:c.canvas,top};
}
function build(){
  const scale = Math.min(devicePixelRatio,2,2200/innerWidth);
  w = canvas.width = Math.round(innerWidth*scale);
  h = canvas.height = Math.round(innerHeight*scale);
  const colors = scenes[index];
  sunX = w*(w<h ? .77 : .72);
  sunY = h*(w<h ? .39 : .363);
  radius = Math.min(w*.143,h*.15);
  sky = surface(h);
  const gradient = sky.createLinearGradient(0,0,0,h*.66);
  gradient.addColorStop(0,colors[1]);
  gradient.addColorStop(.54,colors[2]);
  gradient.addColorStop(1,colors[3]);
  sky.fillStyle = gradient;
  sky.fillRect(0,0,w,h);
  const glow = sky.createRadialGradient(sunX,sunY,radius*.8,sunX,sunY,radius*2.6);
  glow.addColorStop(0,colors[4]+'aa');
  glow.addColorStop(1,colors[4]+'00');
  sky.fillStyle=glow;
  sky.fillRect(0,0,w,h);
  layers=colors.slice(5).map((color,i)=>mountain(i,color));
  draw();
}
function draw(){
  ctx.drawImage(sky.canvas,0,0);
  ctx.fillStyle=scenes[index][4];
  ctx.beginPath();
  ctx.arc(sunX,sunY+Math.sin(time*.34)*h*.009,radius,0,Math.PI*2);
  ctx.fill();
  const rand=randomStream(530);
  for(let i=0;i<26;i++){
    const x=((rand()*1.5+time*(.003+rand()*.006))%1.5-.25)*w;
    const y=(.14+rand()*.38)*h;
    ctx.fillStyle='#fff5cd38';
    ctx.beginPath();
    ctx.ellipse(x,y,w*(.018+rand()*.105),h*(.001+rand()*.003),-.025,0,7);
    ctx.fill();
  }
  layers.forEach(({image,top},i)=>{
    const shift=(i+1)*(offset*.004+Math.sin(time*.19+i)*.0016);
    ctx.drawImage(image,Math.round(w*(shift-.06)),top);
  });
  ctx.strokeStyle='#38242a';
  for(let i=0;i<9;i++){
    const x=w*(1.12-((time*.018+.25+i*.028)%1.3));
    const y=h*((w<h ? .182 : .325)+Math.sin(i*4)*.036+.02*Math.sin(time*.65+i*.6)-i*.006);
    const s=Math.min(w,h)*(.005+rand()*.008);
    const wing=s*(.55*Math.sin(time*4+i*1.8)-.32);
    ctx.lineWidth=s*.16;
    ctx.beginPath();
    ctx.moveTo(x-s,y+wing);
    ctx.quadraticCurveTo(x-s*.36,y-s*.34,x,y);
    ctx.quadraticCurveTo(x+s*.45,y-s*.48,x+s,y+wing-s*.12);
    ctx.stroke();
  }
}
function animate(now){
  time+=Math.min(.05,(now-last)/1000);
  last=now;
  offset+=(pointer-offset)*.045;
  draw();
  frame=requestAnimationFrame(animate);
}
function motion(){
  cancelAnimationFrame(frame);
  const label=paused?'Play motion':'Pause motion';
  $('#motion span').textContent=label;
  $('#motion').ariaLabel=label;
  $('#motion path').setAttribute('d',paused?'M4 3L12 8L4 13Z':'M5 3v10m6-10v10');
  if(!paused) frame=requestAnimationFrame(animate);
}
$('#motion').onclick=()=>{paused=!paused;motion()};
onpointermove=e=>pointer=e.clientX/innerWidth*2-1;
onresize=build;
function select(n){
  index=(n+scenes.length)%scenes.length;
  $('small').textContent='Landscape 0'+(index+1);
  $('output').textContent='0'+(index+1);
  $('h1').innerHTML=scenes[index][0].replace(' ','<br>');
  [...$('.track').children].forEach((button,i)=>button.ariaCurrent=String(i===index));
  build();
  if(!paused){
    canvas.animate([{opacity:.35},{opacity:1}],650);
    $('section').animate([{opacity:0,transform:'translateY(24px)'},{opacity:1,transform:'none'}],550);
  }
}
scenes.forEach(([name],i)=>{
  const button=document.createElement('button');
  button.ariaLabel=name;
  button.onclick=()=>select(i);
  $('.track').append(button);
});
$('#next').onclick=()=>select(index+1);
$('#prev').onclick=()=>select(index-1);
onkeydown=e=>{
  if(e.key==='ArrowLeft') select(index-1);
  if(e.key==='ArrowRight') select(index+1);
};
if(!document.fullscreenEnabled) $('#full').remove();
else {
  $('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  document.onfullscreenchange=()=>$('#full').ariaLabel=document.fullscreenElement?'Exit fullscreen':'Enter fullscreen';
}
let audio, volume, playing=false;
$('#sound').onclick=()=>{
  if(!audio){
    audio=new AudioContext();
    volume=audio.createGain();
    volume.gain.value=0;
    volume.connect(audio.destination);
    // Slowly swell a soft open chord.
    for(const hz of [146.83,220,293.66,369.99,440.5]){
      const tone=audio.createOscillator(), swell=audio.createOscillator();
      const gain=audio.createGain(), depth=audio.createGain();
      gain.gain.value=.035;
      depth.gain.value=.032;
      swell.frequency.value=.04+Math.random()*.09;
      swell.connect(depth).connect(gain.gain);
      tone.frequency.value=hz;
      tone.connect(gain).connect(volume);
      tone.start();
      swell.start();
    }
  }
  audio.resume();
  playing=!playing;
  volume.gain.setTargetAtTime(playing?1:0,audio.currentTime,playing?.55:.08);
  $('#sound').ariaPressed=String(playing);
  $('#sound span').textContent=playing?'Sound on':'Sound off';
};
select(0);
motion();

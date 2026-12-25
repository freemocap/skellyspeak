// Plays at random for half a minute, as wildly as a hand could, and looks for anything that breaks or takes land away.
export default async p => {
  await p.go('fresh&fast'); await p.until('toy.sheet() && !toy.flight()')
  const out = await p.run(`(async()=>{
    let seed=${Number(process.env.SEED ?? 5)};const roll=n=>{seed=(seed*1103515245+12345)%2147483648;return Math.floor(seed/2147483648*n)},nap=ms=>new Promise(r=>setTimeout(r,ms)),until=async(f,ms)=>{const e=performance.now()+ms;while(!f()&&performance.now()<e){for(let i=0;i<7&&!f();i++)toy.tick(.05);await nap(0)}return f()}
    const {world}=toy,log={},count=k=>{log[k]=(log[k]||0)+1},end=performance.now()+22000,probe=()=>{const v=[];for(let i=0;i<80;i++){const a=i*.7,r=1+i*.13;v.push(world.inside({lat:14.8+Math.sin(a)*r,lon:-89+Math.cos(a)*r}).much)}return v}
    let steps=0,shrank=0,stuck=0,slow=0;const press=(id)=>document.getElementById(id).click(),W=innerWidth,H=innerHeight
    while(performance.now()<end){
      steps++;const what=roll(12),before=probe(),day=world.day
      if(toy.visit()){
        const v=toy.visit(),left=v.ground.people.filter(q=>q.answer===null)
        if(left.length&&roll(4)){const q=left[roll(left.length)];toy.approach(q);if(!await until(()=>!document.getElementById('talk').hidden,6000)){count('never got there');toy.talkTo(q)}const b=[...document.querySelectorAll('#talk-answers button')];b[roll(b.length)].click();await nap(40);document.querySelector('#talk-answers button')?.click();count('talked')}
        else{press('out');count('went out');if(!await until(()=>!toy.visit()&&!toy.iris(),4000))stuck++}
      }else if(what<3){const t=toy.visible().filter(v=>v.as==='caught');if(t.length){const s=t[roll(t.length)].s;toy.goIn(s.place,s);count('went into a place');if(!await until(()=>toy.visit()&&!toy.iris(),7000)){stuck++;slow++}}}
      else if(what===3){const h=world.holding,s=h[roll(h.length)];const at={lat:s.place.lat+(roll(200)-100)/40,lon:s.place.lon+(roll(200)-100)/40};toy.fly(at,32,false);await until(()=>!toy.flight(),5000);toy.goInAt(W/2,H/2);if(await until(()=>toy.visit()||(!toy.busy()&&!toy.iris()),7000)&&toy.visit()){count('went into the wild');await until(()=>!toy.iris(),3000)}else count('water')}
      else if(what===4){const t=toy.visible().filter(v=>v.as==='told');if(t.length){toy.show(t[roll(t.length)].s);const b=[...document.querySelectorAll('#do button')].find(b=>b.textContent==='Push toward it');if(b){b.click();count('pushed');if(await until(()=>toy.visit()&&!toy.iris(),9000));else if(!toy.busy())count('pushed at the sea');else stuck++}}}
      else if(what===5){toy.zoomTo([toy.fit(),2,5,11,16,32,64,96][roll(8)]);count('zoomed');for(let i=0;i<8;i++)toy.tick(.05)}
      else if(what===6){toy.tap(roll(W),roll(H));count('tapped');for(let i=0;i<8;i++)toy.tick(.05)}
      else if(what===7){toy.eye.lat+=roll(30)-15;toy.eye.lon+=roll(60)-30;toy.eye.lat=Math.max(-80,Math.min(80,toy.eye.lat));toy.follow=false;count('looked elsewhere');for(let i=0;i<8;i++)toy.tick(.05);await nap(30)}
      else if(what===8){press('land');count('landed');await until(()=>!toy.flight(),6000)}
      else if(what===9){press(roll(3)?'day':'week');count('waited');await nap(100)}
      else if(what===10){const b=[...document.querySelectorAll('#rings button')];if(b.length){b[roll(b.length)].click();count('flew home');await until(()=>!toy.flight(),6000)}}
      else{toy.hoverAt(roll(W),roll(H));const f=toy.visible().filter(v=>v.as==='free');if(f.length){toy.show(f[roll(f.length)].s);const b=[...document.querySelectorAll('#do button')].find(b=>b.textContent.startsWith('Ask'));b?.click();count('asked')}}
      if(world.day===day){const after=probe();if(before.some((x,i)=>after[i]<x-1e-9))shrank++}
      await nap(20)
    }
    return JSON.stringify({steps,shrank,stuck,slow,log,free:world.spots.filter(s=>s.free&&s.camp===null).length,flags:world.spots.filter(s=>s.camp!==null&&s.goal>0).length,rings:world.rings.length,told:toy.visible().filter(v=>v.as==='told').length,sheets:toy.sheets.size,memory:Math.round((performance.memory?.usedJSHeapSize??0)/1e6)+' MB'})
  })()`); console.log(out); console.log(JSON.stringify(await p.frames(400)))
}

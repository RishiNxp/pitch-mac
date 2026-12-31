import {createPortal} from 'react-dom';
import {useEffect,useRef,useState} from 'react';
import type {Sketch} from '../model';

const reference = [
 ['Select, pan and zoom','Click a component or belt line to inspect it. Click empty grid or press Escape to close the inspector. Use Pan or hold Space and drag to move the view. Scroll or pinch to zoom. Home fits all geometry; Reset view returns to the default camera.'],
 ['Place and edit pulleys','Choose Add pulley, then click the grid. The first pulley sits at the origin. Placement returns to Select after one click. Select a pulley to rename it, change its teeth or enter its center coordinates. Its profile applies to the belt and its other pulleys.'],
 ['Route and select belts','Choose Create belt and click pulleys in order. Press Enter to close the loop. To start another loop, choose Create belt again. At a shared center pick the intended pulley. Click a belt span to see its parts and calculated tooth count.'],
 ['Lock teeth and set tolerance','Click the large tooth count, type a target and press Enter. Pitch adjusts pulley positions and can remove conflicting dimensions. Undo restores the edit. Unlock permits free length changes. Tolerance controls the acceptable deviation from a whole tooth.'],
 ['Shared axles and stack order','Right-click a component and add a pulley or gear to its axle. Select a row in the side-view stack to edit that part. Drag stack rows to change their order. Components on the shaft move together; separate pulleys can carry different belts.'],
 ['Tensioners and belt contact','Place a tensioner and drag it toward a straight belt span. Green marks an available attachment. Release to latch. The approach determines inside or outside tension. Right-click to change side, rename, resize, unlock or delete. Losing contact lets the belt relax.'],
 ['Gear meshes','Place two gears and give them matching modules. Drag them together until the pitch circles turn green, then release. Drag a meshed gear around its mate or right-click to unlock. Select a gear to edit its tooth count, module or bore.'],
 ['Dimensions and alignment','Choose horizontal, vertical or center distance. Click two centers, then click to place the dimension. Double-click the number, paste or type millimeters, and press Enter. Horizontal and vertical alignment constrain two centers. Right-click a dimension to delete it.'],
 ['RPM, motion and output','Expand Drivetrain · RPM and motion below the canvas. Choose the train, driver and output. Enter driver RPM, then Play motion. The markers show relative rotation. For a wheel estimate, enter torque at that same operating point, drivetrain efficiency and wheel diameter.'],
 ['Parts and purchase sheets','Select a component and expand Parts & order sheet. Review ambiguous catalog matches, select a variant or mark a custom part. Download the Excel sheet for quantities, catalog prices, stock and product links. The catalog is available offline.'],
 ['Files, history and shortcuts','Save file exports a layout you can reopen or share. Open file imports it. Clear plane asks before replacing a populated layout. Use Undo or Redo for edits. Right-click the grid for tools and shortcuts; Settings lets you change key bindings and appearance.'],
];

export function HelpPage({intro,start,close}:{intro:boolean;start:()=>void;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,search]=useState('');
  useEffect(()=>{dialog.current?.showModal();},[]);
  const topics=reference.filter(t=>t.join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog className="pitch-help" ref={dialog} onCancel={close} aria-labelledby="help-title">
    <header><img src="./pitch-logo.png" alt=""/><strong>Pitch</strong><button onClick={close} aria-label="Close help">×</button></header>
    <h1 id="help-title">{intro?'Build your first drivetrain':'Tips and tools'}</h1>
    {intro?<><p>Use the actual editor to build a belt drive, tension it and carry motion through a shared shaft into a gear pair. Your practice layout stays separate from your saved work.</p>
      <ol><li>Place the driver and output pulleys.</li><li>Connect the belt, attach a tensioner and dimension the shafts.</li><li>Add and mesh gears, then find motion estimates and the parts sheet.</li></ol>
      <button className="guide-action" onClick={start}>Start guided build</button> <button onClick={close}>Skip tutorial</button></>:
      <><button onClick={start}>Replay guided build</button><input type="search" aria-label="Search tips" placeholder="Find a tool or action" value={query} onChange={e=>search(e.target.value)}/>
      {topics.map(([title,text])=><details key={title}><summary>{title}</summary><p>{text}</p></details>)}{!topics.length&&<p>No matching tips.</p>}</>}
  </dialog>;
}

type Cue = [phase:number,title:string,action:string,detail:string,selector:string,point?:'origin'|'output'|'span'|'offset'|'gear-space'];

function Spotlight({selector,point}:{selector:string;point?:Cue[5]}) {
  const frame=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const light=frame.current;
    if(!light || !selector)return;
    let previous='', request=0, revealed=false;
    function follow(){
      const target=document.querySelector(selector);
      if(!light)return;
      if(target){
        const scroll=target.closest('.inspector-scroll');
        if(scroll && !revealed){target.scrollIntoView({block:'nearest'});revealed=true;}
        const rect=target.getBoundingClientRect();
        const clip=scroll?.getBoundingClientRect();
        const top=Math.max(rect.top,clip?.top ?? 0), bottom=Math.min(rect.bottom,clip?.bottom ?? window.innerHeight);
        let x=rect.left+rect.width/2,y=(top+bottom)/2;
        const canvas=target.closest('svg')?.getBoundingClientRect();
        if(point==='gear-space' && canvas){x+=canvas.right-x>100?78:-78;y+=canvas.bottom-y>75?48:-48;}
        if(point==='offset' && canvas)y+=y-canvas.top>92?-72:72;
        if(point==='output' && canvas)x=Math.min(canvas.right-34,x+Math.min(175,canvas.width*.26));
        const w=point?52:Math.max(36,rect.width+12),h=point?52:Math.max(34,bottom-top+12);
        const bounds=[x-w/2,y-h/2,w,h].map(Math.round);
        light.hidden=!target.getClientRects().length || bottom<top;
        if(bounds.join()!==previous){
          light.classList.toggle('tracking',!!previous);
          Object.assign(light.style,{left:bounds[0]+'px',top:bounds[1]+'px',width:bounds[2]+'px',height:bounds[3]+'px'});
          previous=bounds.join();
        }
      }else light.hidden=true;
      request=requestAnimationFrame(follow);
    }
    follow();
    return ()=>cancelAnimationFrame(request);
  },[selector,point]);
  return selector?createPortal(<div ref={frame} aria-hidden="true" className={'practice-light'+(point?' round':'')}>{(point || selector.includes('.toolbar') || selector==='[aria-label="Center distance"]')&&<i/>}</div>,document.body):null;
}

export function PracticeGuide({sketch,selected,tool,finish}:{sketch:Sketch;selected:string|null;tool:string;finish:()=>void}) {
  const [inspected,setInspected]=useState(false);
  const [overview,setOverview]=useState(0);
  const [menu,setMenu]=useState('');
  const [dimension,setDimension]=useState('');
  const [more,setMore]=useState(false);
  useEffect(()=>{
    const canvas=document.querySelector('svg[aria-label="Belt pulley sketch workspace"]');
    const tools=document.querySelector<HTMLDetailsElement>('.toolbar-more');
    if(!canvas || !tools)return;
    const sync=()=>{
      setMenu(canvas.getAttribute('data-guide-menu') ?? '');
      setDimension(canvas.getAttribute('data-guide-dimension') ?? '');
      setMore(tools.open);
    };
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(canvas,{attributes:true,attributeFilter:['data-guide-menu','data-guide-dimension']});
    tools.addEventListener('toggle',sync);
    return ()=>{observer.disconnect();tools.removeEventListener('toggle',sync);};
  },[]);
  useEffect(()=>{if(selected==='BELT')setInspected(true);},[selected]);
  const [driver,output]=sketch.pulleys;
  const spacing=sketch.dimensions.find(d=>d.kind==='aligned' && [d.fromId,d.toId].includes(driver?.id) && [d.fromId,d.toId].includes(output?.id));
  const [original,setOriginal]=useState<{id:string;value:number}|null>(null);
  useEffect(()=>{
    if(!spacing)setOriginal(null);
    else if(original?.id!==spacing.id)setOriginal({id:spacing.id,value:spacing.valueMm});
  },[spacing,original]);
  const [rpmOpen,setRpmOpen]=useState(false);
  const [partsOpen,setPartsOpen]=useState(false);
  useEffect(()=>{
    const sync=()=>{
      setRpmOpen(!!document.querySelector('.rpm-board[open]'));
      setPartsOpen(!!document.querySelector('.order-panel[open]'));
    };
    sync();document.addEventListener('toggle',sync,true);
    return ()=>document.removeEventListener('toggle',sync,true);
  },[selected]);
  const part=(id:string)=>'[data-object-id="'+CSS.escape(id)+'"] .object-body';
  function next():Cue {
    if(!driver || !output){
      const first=!driver, placing=tool==='add-pulley';
      return [first?1:2,first?'Place the driver':'Place the output',placing?(first?'Click the origin':'Click the marked grid point'):'Click Add pulley',placing?(first?'The first pulley anchors your drivetrain.':'Leave room between the two shafts for the belt.'):(first?'Choose the tool in the toolbar.':'Choose the tool again to place a second pulley.'),placing?'.origin-dot':'.toolbar [aria-label="Add pulley"]',placing?(first?'origin':'output'):undefined];
    }
    if(output.toothCount!==40)return selected===output.id
      ?[3,'Size the output','Set Tooth count to 40','Press Enter to apply the size.','input[aria-label="Tooth count"]']
      :[3,'Size the output','Click the second pulley','Its properties open on the left.',part(output.id)];
    const route=sketch.route;
    if(route.length<3 || route[0]!==route.at(-1)){
      if(tool!=='route')return [4,'Route the belt','Click Create belt','Choose the pulleys the belt should run around.','.toolbar [aria-label="Create belt"]'];
      if(route.length<2)return [4,'Route the belt',route.length?'Click the other pulley':'Click the driver pulley','Each click adds a pulley to the route.',part(route.includes(driver.id)?output.id:driver.id)];
      return [4,'Close the loop','Press Enter to create the belt','Pitch joins the spans into a closed loop.',part(route[0]!)];
    }
    if(!inspected)return [5,'Inspect the belt','Click the marked belt span','The inspector shows its calculated tooth count.','.belt-segment .belt-line','span'];
    const tensioner=sketch.idlers.find(t=>t.locked) ?? sketch.idlers[0];
    if(!tensioner)return tool==='add-idler'
      ?[6,'Tension the belt','Click the marked belt span','Green previews contact. Click to attach the tensioner.','.belt-segment .belt-line','span']
      :[6,'Tension the belt','Click Add tensioner','A tensioner changes the belt path between shafts.','.toolbar [aria-label="Add tensioner"]'];
    if(!tensioner.locked)return [6,'Attach the tensioner','Drag the tensioner toward a belt span','Release at green contact. Your approach chooses inside or outside tension.',part(tensioner.id)];
    if(tensioner.label===tensioner.id)return menu===tensioner.id
      ?[7,'Edit at the part','Give the tensioner a name','Try “Take-up” and press Enter. This menu also lets you resize, switch sides or unlock it.','[aria-label="Context tensioner name"]']
      :[7,'Edit at the part','Right-click the tensioner','Open its actions directly on the canvas.',part(tensioner.id)];
    if(!spacing){
      if(tool!=='dimension-aligned')return more
        ?[8,'Dimension the shafts','Choose Center distance','Horizontal measures X, vertical measures Y, and center distance measures the straight line between shafts.','[aria-label="Center distance"]']
        :[8,'Dimension the shafts','Open Dimensions','Choose horizontal for X, vertical for Y, or center distance for the full shaft spacing.','.toolbar-more summary'];
      if(dimension==='place')return [8,'Place the measurement','Click clear grid above or below the belt','The third click positions the dimension label.',part(driver.id),'offset'];
      return dimension
        ?[8,'Measure shaft spacing','Click the other pulley center','Next you’ll position the measurement.',part(dimension===driver.id?output.id:driver.id)]
        :[8,'Measure shaft spacing','Click the driver center','This is the first end of your measurement.',part(driver.id)];
    }
    if(!original || original.id!==spacing.id || original.value===spacing.valueMm){
      const distance=Math.ceil(original?.value ?? spacing.valueMm)+5;
      const label='[data-dimension-id="'+CSS.escape(spacing.id)+'"]';
      return [8,'Change the shaft spacing','Double-click the dimension number','Type '+distance+' mm and press Enter. Watch the output shaft move and the belt follow.',label+' :is(.dimension-value,.dimension-inline-input)'];
    }
    const tx=sketch.transmission;
    const shaft=tx?.axles.find(a=>a.componentIds.includes(output.id));
    const shared=tx?.gears.find(g=>g.axleId===shaft?.id);
    if(!shared)return menu===output.id
      ?[9,'Build a shared axle','Click Add gear to this axle','The gear and pulley now share a shaft and turn together.','[data-guide="axle-gear"]']
      :[9,'Build a shared axle','Right-click the output pulley','The dimension now holds your edited spacing. Add a gear to transmit motion from the same shaft.',part(output.id)];
    const mate=tx?.gears.find(g=>g.axleId!==shared.axleId);
    if(!mate)return tool==='add-gear'
      ?[10,'Place a mating gear','Click the marked open grid','Give this gear its own shaft beside the shared axle.',part(shared.id),'gear-space']
      :[10,'Place a mating gear','Click Add gear','Right-click the shared shaft anytime to see its stack or edit a part.','.toolbar [aria-label="Add gear"]'];
    if(!tx?.meshes.some(m=>[m.gearAId,m.gearBId].includes(shared.id)&&[m.gearAId,m.gearBId].includes(mate.id)))
      return [10,'Mesh the gears','Drag the separate gear toward the shared shaft','Release when both pitch circles turn green. Meshing requires matching modules.',part(mate.id)];
    if(overview===0)return rpmOpen
      ?[11,'Read the drivetrain results','Follow power from driver to output','Choose a driver and output to see reduction. Enter driver RPM for shaft speeds. Expand the wheel estimate for speed and torque.','.rpm-board']
      :[11,'From geometry to motion','Open Drivetrain · RPM and motion','Your gears are meshed. Open the board below to see what the train does.','.rpm-board summary'];
    if(overview===1){
      if(!selected)return [12,'Build a parts list','Click the driver pulley','Its inspector contains the parts sheet.',part(driver.id)];
      return partsOpen
        ?[12,'Read your parts sheet','Review matches before downloading','Categorized lists matched parts. Resolve items under Needs review, then use Download order sheet to export the spreadsheet.','.order-panel']
        :[12,'Build a parts list','Open Parts & order sheet','Click the section in the left inspector to see the parts in this layout.','.order-panel summary'];
    }
    return [13,'Practice complete','Your compound drive is ready','Save a copy with Save file, or return to your own workspace.',''];
  }
  const [phase,title,action,detail,target,point]=next();
  useEffect(()=>{
    if(phase!==11 || !rpmOpen)return;
    const board=document.querySelector('.rpm-board');
    if(!board)return;
    const advance=()=>setOverview(1);
    const atBottom=()=>{if(board.scrollTop>0 && board.scrollTop+board.clientHeight>=board.scrollHeight-2)advance();};
    const timer=window.setTimeout(advance,10000);
    board.addEventListener('scroll',atBottom);
    return ()=>{clearTimeout(timer);board.removeEventListener('scroll',atBottom);};
  },[phase,rpmOpen]);
  const keyPrompt=(text:string)=>text.split(/(Press Enter)/).map((piece,i)=>piece==='Press Enter'?<span key={i}>Press <kbd>Enter</kbd></span>:piece);
  return <section className="practice-guide" aria-label="Guided build"><Spotlight selector={target} point={point}/>
    <div key={action} className="practice-instruction" aria-live="polite"><small>Guided build · {phase} / 13</small><h2>{title}</h2>
    <p><strong>{keyPrompt(action)}</strong> <TypedDetail key={detail} text={detail}/></p></div>
    <div>{((phase===11 && rpmOpen) || (phase===12 && selected && partsOpen)) && <button className="guide-action" onClick={()=>setOverview(overview+1)}>{phase===11?"See parts sheet":"Finish tour"}</button>}<button onClick={finish}>{phase===13?"Return to workspace":"Leave practice"}</button></div></section>;
}


function TypedDetail({text}:{text:string}){
  const [count,setCount]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches?text.length:0);
  useEffect(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let count=0;
    const timer=window.setInterval(()=>{
      count=Math.min(count+2,text.length);
      setCount(count);
      if(count===text.length)window.clearInterval(timer);
    },48);
    return ()=>window.clearInterval(timer);
  },[text]);
  return <span className="practice-typed"><span aria-hidden="true">{text.slice(0,count)}</span><span className="practice-transcript">{text}</span></span>;
}

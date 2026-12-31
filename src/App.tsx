import { useEffect, useMemo, useRef, useState } from 'react';
import { createEmptySketch } from './demo';
import {HelpPage,PracticeGuide} from './components/Learning';
import FitBelt from './components/FitBelt';

import DrivePanel from './components/DrivePanel';
import PropertiesPanel from './components/PropertiesPanel';
import OrderPanel from './components/OrderPanel';
import SketchCanvas from './components/SketchCanvas';
import { Preferences, defaults, type Bindings } from './components/Preferences';
import Toolbar from './components/Toolbar';
import WelcomePage from './components/WelcomePage';
import Icon from './components/Icon';
import { calculateBeltGeometry } from './geometry';
import { parseSketchJson } from './persistence';
import type { BeltGeometryResult, HistoryState, LineSegment, Point, Sketch, SketchDimension, SketchTool } from './model';
import { createTensionerOnSpan, removeIdlerFromBeltRoute, tensionSideForApproach } from './tensioner';
import { createPulleyOnSpan } from './pulleyPlacement';
import { reduceSketch } from './state';
import type { SketchAction } from './state';
import type { Camera } from './viewport';
import { DEFAULT_GOBILDA_GEAR, sketchForBeltStage } from './transmission';

type DimensionKind = SketchDimension['kind'];


function hasSketchContent(sketch: Sketch): boolean {
  return sketch.pulleys.length > 0 || sketch.idlers.length > 0 || sketch.route.length > 0
    || sketch.dimensions.length > 0 || sketch.constraints.length > 0
    || (sketch.transmission?.gears.length ?? 0) > 0 || (sketch.transmission?.belts.length ?? 0) > 0;
}

function nextId(prefix: string, sketch: Sketch): string {
  const ids = [...sketch.pulleys, ...sketch.idlers, ...sketch.dimensions, ...sketch.constraints]
    .map((item) => Number(item.id.replace(/^\D+/, '')))
    .filter(Number.isFinite);
  return `${prefix}${Math.max(0, ...ids) + 1}`;
}

function findObject(sketch: Sketch, id: string): Point | undefined {
  return sketch.pulleys.find((item) => item.id === id) ?? sketch.idlers.find((item) => item.id === id) ?? sketch.transmission?.axles.find(axle => axle.componentIds.includes(id));
}

function initialDimensionValue(sketch: Sketch, kind: DimensionKind, fromId: string, toId: string): number {
  const first = findObject(sketch, fromId);
  const second = findObject(sketch, toId);
  if (!first || !second) return 0;
  if (kind === 'horizontal') return second.x - first.x;
  if (kind === 'vertical') return second.y - first.y;
  return Math.hypot(second.x - first.x, second.y - first.y);
}

declare const __PITCH_REVISION__: string;
function preference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Preferences are optional. */ }
}

function restoreLayout(): Sketch | null {
  try {
    const saved = JSON.parse(localStorage.getItem('pitch.session') ?? 'null');
    if (!saved?.sketch) return null;
    const restored = parseSketchJson(JSON.stringify(saved.sketch));
    if (saved.revision !== __PITCH_REVISION__) {
      try { localStorage.setItem('pitch.session.beforeUpgrade', JSON.stringify(saved)); } catch { /* A full store still permits read-only recovery. */ }
    }
    return restored;
  } catch { return null; }
}

export default function App() {
  const [settings,setSettings] = useState(false);
  const [motion,setMotion]=useState<Record<string,number>>({});

  const [light,setLight] = useState(()=>preference('pitch.theme')==='light');
  const [binds,setBinds] = useState<Bindings>(()=>{try{return {...defaults,...JSON.parse(localStorage.getItem('pitch.keys')||'{}')}}catch{return defaults}});
  useEffect(()=>{document.documentElement.dataset.theme=light?'light':'dark';remember('pitch.theme',light?'light':'dark')},[light]);
  useEffect(()=>{remember('pitch.keys',JSON.stringify(binds))},[binds]);
  const [restored] = useState(restoreLayout);
  const [workspace, setWorkspace] = useState<HistoryState>(() => ({
    past: [], present: restored ?? createEmptySketch(), future: [], activeEdit: null,
  }));
  const [practice,setPractice]=useState(false);
  const [practiceRun,setPracticeRun]=useState(0);
  const [training,setTraining]=useState<HistoryState>(()=>({present:createEmptySketch(),past:[],future:[],activeEdit:null}));
  const history=practice?training:workspace;
  const setHistory=practice?setTraining:setWorkspace;
  const sketch = history.present;
  const [page, setPage] = useState<'welcome' | 'calculator'>(restored && location.protocol !== 'belt-pulley:' ? 'calculator' : 'welcome');
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    if (page !== 'calculator' || practice) return;
    try {
      localStorage.setItem('pitch.session', JSON.stringify({ revision: __PITCH_REVISION__, sketch }));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }, [page, sketch, practice]);
  const [help,setHelp]=useState<'intro'|'tips'|null>(()=>preference('pitch.tutorialSeen')?null:'intro');
  useEffect(()=>{if(help==='intro')remember('pitch.tutorialSeen','1');},[help]);
  const [confirmNewLayout, setConfirmNewLayout] = useState(false);
  const [pendingImport, setPendingImport] = useState<Sketch | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<SketchTool>('select');
  const [fitRequest, setFitRequest] = useState(0);
  const [interactionNotice, setInteractionNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const geometry: BeltGeometryResult = useMemo(() => calculateBeltGeometry(sketch), [sketch]);

  useEffect(() => {
    const ids = new Set([
      ...sketch.pulleys.map((item) => item.id),
      ...sketch.idlers.map((item) => item.id),
      ...(sketch.transmission?.gears.map(item => item.id) ?? []),
      ...sketch.dimensions.map((item) => item.id),
      ...sketch.constraints.map((item) => item.id),
      ...(sketch.route.length ? ['BELT'] : []),
    ]);
    if (selectedId && !ids.has(selectedId)) setSelectedId(null);
  }, [selectedId, sketch]);

  const dispatch = (action: SketchAction) => {
    setInteractionNotice(null);
    setHistory((current) => reduceSketch(current, action));
  };

  const addPulleyAt = (point: Point, span?: LineSegment, beltId?: string) => {
    const id = nextId('P', sketch);
    const belt = sketch.transmission?.belts.find(b=>b.id===beltId);
    const pulley = span ? createPulleyOnSpan(belt ? sketchForBeltStage(sketch,belt) : sketch, span, point, id)
      : { id, label: id, toothCount: 20, profile: sketch.profile, ...point, isOrigin: false };
    if (!pulley) {
      setInteractionNotice('No clearance for a 20T pulley here. Choose a longer belt span or move nearby pulleys.');
      return;
    }
    if (belt && belt.id!==sketch.activeBeltId) dispatch({type:'SET_ACTIVE_BELT',id:belt.id});
    dispatch({ type: 'ADD_PULLEY', pulley, ...(span ? { segment: { fromId: span.fromId, toId: span.toId } } : {}) });
    setSelectedId(id);
    setTool('select');
  };

  const addGear = (hostId?: string, point?: Point) => {
    const next = Math.max(0, ...(sketch.transmission?.gears ?? []).map(gear => Number(gear.id.replace(/^\D+/, '')) || 0)) + 1;
    const host = hostId ? sketch.pulleys.find(item => item.id === hostId) : undefined;
    const axleId = hostId ? sketch.transmission?.axles.find(axle => axle.componentIds.includes(hostId))?.id ?? `AX-${hostId}` : `AX-G${next}`;
    const gear = { id: `G${next}`, name: `Gear ${next}`, axleId, plane: 0, ...DEFAULT_GOBILDA_GEAR };
    dispatch({ type: 'ADD_GEAR', gear, hostId, x: host?.x ?? point?.x ?? sketch.view.centerX, y: host?.y ?? point?.y ?? sketch.view.centerY });
    setSelectedId(gear.id);
  };

  const addCoaxialPulley = (hostId: string) => {
    const host = sketch.pulleys.find(item => item.id === hostId) ?? sketch.transmission?.axles.find(a => a.componentIds.includes(hostId));
    if (!host) return;
    const id = nextId('P', sketch);
    dispatch({ type: 'ADD_COAXIAL_PULLEY', hostId, pulley: {
      id, label: id, toothCount: 16, profile: sketch.profile, x: host.x, y: host.y, isOrigin: false,
    } });
    setSelectedId(id);
  };

  const addFreeIdler = (point: Point) => {
    const id = nextId('T', sketch);
    dispatch({ type: 'ADD_IDLER', idler: { id, label: id, diameterMm: 30, x: point.x, y: point.y, beltId: null, locked: false, tensionSide: 'outside' } });
    setSelectedId(id);
    setTool('select');
  };

  const addIdlerOnSegment = (beltId: string, span: LineSegment, point: Point) => {
    const id = nextId('T', sketch);
    const belt = sketch.transmission?.belts.find(item => item.id === beltId);
    const stageSketch = belt ? sketchForBeltStage(sketch, belt) : sketch;
    const idler = createTensionerOnSpan(stageSketch, span, point, id, tensionSideForApproach(stageSketch, span, point));
    if (!idler) {
      setInteractionNotice('No clearance for a tensioner on this span. Choose another straight span.');
      return;
    }
    dispatch({
      type: 'ADD_IDLER', idler, beltId, segment: { fromId: span.fromId, toId: span.toId },
    });
    setSelectedId(id);
    setTool('select');
  };

  const latchIdlerOnSegment = (idlerId: string, beltId: string, span: LineSegment, point: Point): boolean => {
    const idler = sketch.idlers.find(item => item.id === idlerId);
    const belt = sketch.transmission?.belts.find(item => item.id === beltId);
    if (!idler || !belt) return false;
    const route = removeIdlerFromBeltRoute(sketch, belt.route, idlerId);
    const stageSketch = sketchForBeltStage(sketch, { ...belt, route });
    const snapped = createTensionerOnSpan(stageSketch, span, point, idlerId, tensionSideForApproach(stageSketch, span, point), idler.diameterMm);
    if (!snapped) return false;
    dispatch({ type: 'LATCH_IDLER', id: idlerId, beltId, tensionSide: snapped.tensionSide, fromId: span.fromId, toId: span.toId, point: { x: snapped.x, y: snapped.y } });
    return true;
  };

  const deleteSelection = (id: string) => {
    if (id === 'BELT') {
      dispatch({ type: 'CLEAR_ROUTE' });
    } else if (sketch.pulleys.some((item) => item.id === id) || sketch.idlers.some((item) => item.id === id)) {
      dispatch({ type: 'DELETE_OBJECT', id });
    } else if (sketch.dimensions.some((item) => item.id === id)) {
      dispatch({ type: 'REMOVE_DIMENSION', id });
    } else if (sketch.constraints.some((item) => item.id === id)) {
      dispatch({ type: 'REMOVE_CONSTRAINT', id });
    }
    setSelectedId(null);
  };

  const applyConstraint = (kind: 'horizontal' | 'vertical', firstId: string, secondId: string) => {
    dispatch({ type: 'ADD_CONSTRAINT', constraint: { id: nextId('C', sketch), firstId, secondId, kind } });
    setTool('select');
  };

  const placeDimension = (kind: DimensionKind, fromId: string, toId: string, offsetMm: number) => {
    const id = nextId('D', sketch);
    dispatch({
      type: 'ADD_DIMENSION',
      dimension: { id, fromId, toId, kind, valueMm: initialDimensionValue(sketch, kind, fromId, toId), offsetMm },
    });
    setSelectedId(id);
    setTool('select');
  };

  const commitDimension = (id: string, valueMm: number) => {
    if (!Number.isFinite(valueMm)) return;
    dispatch({ type: 'SET_DIMENSION_VALUE', id, valueMm });
    setSelectedId(id);
  };

  const startNewLayout = () => {
    dispatch({ type: 'NEW_SKETCH' });
    setSelectedId(null);
    setTool('select');

    setPage('calculator');
    setConfirmNewLayout(false);
  };

  const [entering,setEntering] = useState(false);
  useEffect(()=>{
    if (!entering) return;
    const timer = window.setTimeout(()=>setEntering(false),800);
    return ()=>window.clearTimeout(timer);
  },[entering]);
  const enterCalculator = () => {
    setEntering(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);


    setPage('calculator');
  };

  const requestNewLayout = () => {
    if (hasSketchContent(sketch)) setConfirmNewLayout(true);
    else startNewLayout();
  };

  const fitView = () => setFitRequest((value) => value + 1);
  const saveFile = () => {
    const blob = new Blob([JSON.stringify({ version: 1, sketch }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'belt-layout.json'; anchor.click();
    URL.revokeObjectURL(url);
  };
  const openFile = async (file?: File) => {
    if (!file) return;
    setInteractionNotice(null);
    setConfirmNewLayout(false);
    setPendingImport(null);
    try {
      const parsed = parseSketchJson(await file.text());

      setPage('calculator');
      if (hasSketchContent(sketch)) setPendingImport(parsed);
      else { setHistory(current => reduceSketch(current, { type: 'LOAD_SKETCH', sketch: parsed })); setSelectedId(null); setTool('select'); }
    }
    catch (error) {
      setInteractionNotice(error instanceof Error ? error.message : 'Could not open this sketch file.');

      setPage('calculator');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };
  const confirmImport = () => {
    if (!pendingImport) return;
    setHistory(current => reduceSketch(current, { type: 'LOAD_SKETCH', sketch: pendingImport }));
    setPendingImport(null); setConfirmNewLayout(false); setSelectedId(null); setTool('select');  setPage('calculator');
  };
  const resetView = () => dispatch({ type: 'SET_VIEW', view: { centerX: 0, centerY: 0, zoom: 1 } });

  useEffect(() => {
    if (page !== 'calculator' || settings || help) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const editingText = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);
      if (editingText) return;
      if (event.key === 'Enter' && tool === 'route' && sketch.route.length >= 2 && sketch.route[0] !== sketch.route.at(-1)
        && !(target instanceof Element && target.closest('.pulley-stack-picker, input, select'))) {
        event.preventDefault();
        dispatch({ type: 'ROUTE_CLICK', objectId: sketch.route[0]! });
        setTool('select');
        return;
      }
      if (event.key === 'Escape') {
        setConfirmNewLayout(false);
        setPendingImport(null);
        setTool('select');
        setSelectedId(null);
        setInteractionNotice(null);
        setHistory(current => current.activeEdit ? reduceSketch(current, { type: 'UNDO' }) : { ...current, notice: null });
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setHistory((current) => reduceSketch(current, { type: event.shiftKey ? 'REDO' : 'UNDO' }));
        setSelectedId(null);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        setHistory((current) => reduceSketch(current, { type: 'REDO' }));
        setSelectedId(null);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        deleteSelection(selectedId);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const match = Object.entries(binds).find(([,key])=>key===event.key.toLowerCase());
      if (match) { event.preventDefault(); setTool(match[0] as SketchTool); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, selectedId, sketch, tool, binds, settings,help]);

  const routeClosed = sketch.route.length >= 3 && sketch.route[0] === sketch.route.at(-1);
  const endPractice=()=>{setPractice(false);setSelectedId(null);setTool('select');setInteractionNotice(null);setMotion({});setConfirmNewLayout(false);};
  const startPractice=()=>{setPracticeRun(run=>run+1);setTraining({present:createEmptySketch(),past:[],future:[],activeEdit:null});setPractice(true);setHelp(null);setSelectedId(null);setTool('select');setPage('calculator');setInteractionNotice(null);setConfirmNewLayout(false);setPendingImport(null);setMotion({});};
  return <>
    {help && <HelpPage intro={help==='intro'} start={startPractice} close={()=>setHelp(null)}/>}
    <input ref={fileInputRef} type="file" accept="application/json,.json" hidden onChange={event => void openFile(event.target.files?.[0])} />
    {(page === 'welcome' || entering) && <div className={'welcome-shell'+(entering?' layout-handoff':'')} inert={entering}
      onAnimationEnd={event=>{if(event.target===event.currentTarget && event.animationName==='welcome-release')setEntering(false)}}>
      <WelcomePage onStart={enterCalculator} onOpenFile={()=>fileInputRef.current?.click()}/>
    </div>}
    {page === 'calculator' && <div key={practice?"practice":"workspace"} className="app-shell" inert={entering} onKeyDown={event => {
      const field = event.target;
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) {
        event.stopPropagation();
        field.blur();
      }
    }}>
      <header className="topbar">
        <button className="brand" aria-label="Return to Pitch home" onClick={()=>{if(practice)endPractice();setPage("welcome");}}>
          <div className="brand-mark"><img className="pitch-logo" src="./pitch-logo.png" alt="" /></div>
          <div className="brand-name"><b>Pitch</b><small>ROBOTICS DRIVE LAYOUT</small></div>
        </button>
        <div className="topbar-spacer" />
        <div className="topbar-controls"><button className="topbar-action" onClick={()=>setSettings(true)}>Settings</button>

          <button className="topbar-action" type="button" disabled={practice} onClick={() => fileInputRef.current?.click()}><Icon name="folder" size={15} />Open file</button>
          <button className="topbar-action" type="button" onClick={saveFile}><Icon name="save" size={15} />Save file</button>
          <button className="topbar-action" onClick={()=>setHelp("tips")}><Icon name="info" size={15}/>Tips</button>
          {confirmNewLayout || pendingImport ? (
            <div className="new-layout-confirmation" role="group" aria-label="Confirm replacing the current sketch">
              <span>{pendingImport ? "Replace the current sketch?" : "Clear everything on the plane?"}</span>
              <button className="topbar-action" type="button" onClick={() => { setConfirmNewLayout(false); setPendingImport(null); }}>Cancel</button>
              <button className="topbar-action primary" type="button" onClick={pendingImport ? confirmImport : startNewLayout}><Icon name="check" size={15} />{pendingImport ? "Replace sketch" : "Clear plane"}</button>
            </div>
          ) : (
            <button className="topbar-action primary" type="button" disabled={practice} onClick={requestNewLayout}><Icon name="trash" size={15} />Clear plane</button>
          )}
        </div>
      </header>

      {saveFailed && !practice && <div className="save-warning" role="status">Autosave unavailable. Use Save file before closing Pitch.</div>}
      {settings && <Preferences binds={binds} setBinds={setBinds} light={light} setLight={setLight} close={()=>setSettings(false)}/>}
      <Toolbar binds={binds}
        tool={tool}
        canUndo={history.past.length > 0 || history.activeEdit !== null}
        canRedo={history.future.length > 0}
        onToolChange={(next) => { setTool(next); setInteractionNotice(null); }}
        onUndo={() => { dispatch({ type: 'UNDO' }); setSelectedId(null); }}
        onRedo={() => { dispatch({ type: 'REDO' }); setSelectedId(null); }}
        onFit={fitView}
        onReset={resetView}
      />

      <main className={"workspace-shell"+(!selectedId?" collapsed":"")}>
        {selectedId && <aside className="inspector-panel" aria-label="Design properties">
          {sketch.transmission?.belts.filter(b=>selectedId==='BELT'?b.id===sketch.activeBeltId:b.route.includes(selectedId)).map(b=>{
            const stage=sketchForBeltStage(sketch,b);
            return <FitBelt key={b.id} sketch={stage} geometry={calculateBeltGeometry(stage)} onAction={dispatch}/>;
          })}
          <div className="inspector-scroll">
          <PropertiesPanel sketch={sketch} selectedId={selectedId} onAction={dispatch} onDelete={deleteSelection} onSelect={setSelectedId} onAddCoaxialPulley={addCoaxialPulley} />

          <OrderPanel sketch={sketch} onAction={dispatch} />

          </div>
        </aside>}
        <section className="center-workspace" aria-label="Sketch canvas">
          <div className="workspace-subbar">
            <span className="view-chip">XY plane</span>
            <div className={`workspace-status${routeClosed && !geometry.valid ? ' invalid' : ''}`}><i />{routeClosed ? geometry.valid ? 'BELT ROUTE CLOSED' : 'INVALID BELT GEOMETRY' : 'SKETCH EDITING'}</div>
          </div>
          {practice && <PracticeGuide tool={tool} key={practiceRun} sketch={sketch} selected={selectedId} finish={endPractice}/>}
          <SketchCanvas motion={motion} onShortcuts={()=>setSettings(true)}
            sketch={sketch}
            geometry={geometry}
            selectedId={selectedId}
            tool={tool}
            fitRequest={fitRequest}
            notice={interactionNotice ?? history.notice ?? null}
            onNotice={setInteractionNotice}
            onViewChange={(view: Camera) => dispatch({ type: 'SET_VIEW', view })}
            onSelect={setSelectedId}
            onAddPulleyAt={addPulleyAt}
            onAddCoaxialPulley={addCoaxialPulley}
            onAction={dispatch}
            onToolChange={(next) => { setTool(next); setInteractionNotice(null); }}
            onUndo={() => { dispatch({ type: 'UNDO' }); setSelectedId(null); }}
            onRedo={() => { dispatch({ type: 'REDO' }); setSelectedId(null); }}
            onFit={fitView}
            onReset={resetView}
            canUndo={history.past.length > 0 || history.activeEdit !== null}
            canRedo={history.future.length > 0}
            onAddGear={addGear}
            onAddFreeIdler={addFreeIdler}
            onAddIdlerOnSegment={addIdlerOnSegment}
            onLatchIdlerOnSpan={latchIdlerOnSegment}
            onDeleteObject={deleteSelection}
            onMoveObject={(id, point) => dispatch({ type: 'MOVE_OBJECT', id, ...point })}
            onBeginDrag={(id) => dispatch({ type: 'BEGIN_DRAG', id })}
            onEndDrag={() => dispatch({ type: 'END_DRAG' })}
            onRouteObject={(objectId) => {
              dispatch({ type: 'ROUTE_CLICK', objectId });
              if (!routeClosed && sketch.route.length >= 2 && objectId === sketch.route[0]) setTool('select');
            }}
            onPlaceDimension={placeDimension}
            onAddConstraint={applyConstraint}
            onCommitDimension={commitDimension}
          />

          <details className="rpm-board">
            <summary>Drivetrain · RPM and motion</summary>
          <DrivePanel onMotion={setMotion} sketch={sketch} geometry={geometry} onAction={dispatch} />
          </details>
        </section>
      </main>
    </div>}
  </>;
}

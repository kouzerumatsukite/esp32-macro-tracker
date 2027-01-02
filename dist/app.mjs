import {ensureMacroBudget,macroValues,manualMacroLimits,growthValues} from './macro-budget.mjs';
import {installTouchPiano} from './touch-piano.mjs';
import {sharedComponentInfo,editorModeInfo,slotLabels,macroNumber as formatMacroNumber,macroIndexFromText,inlineVolumeFromText,volumeNumber,showPatternLoopControls} from './ui-clarity.mjs';
import {createQuickBar} from './quick-bar.mjs';
import {COMPONENT_NAMES,componentUsers,linkComponent,makeComponentUnique,packProject,commitComponentValues} from './macro-components.mjs';
import {macroPitchPreview,macroPitchRect,macroPlayheads,macroRainLanes,macroModeColor} from './macro-pitch-preview.mjs';
import {createProjectLibrary,projectEntry,libraryId} from './project-library.mjs';
import {EXAMPLE_CATALOG} from './example-catalog.mjs';
import {macroBankHue,macroBankColor,macroUsage,bankOrder,remapBank,deleteMacro,bankPayload,singlePayload,parseBankPayload,pasteMacro,appendBank,replaceBank} from './macro-bank.mjs';
import {VOICE_COLORS, rainfallColor, rainfallOpacity, rainfallShade, isMuted, muteVoice, soloVoice, resizeSolo, scopeGestures, voiceTitleGlow} from './voice-visuals.mjs';
import {
  HZ, normalizeEngineHz, formatTickTime, formatStepNumber, noiseFrequency, MACRO_RATES, engineHz, macroRate, MAX_STEPS, macroRows, MAX_MACROS, MAX_BANK, MAX_FRAMES_PER_ROW, MAX_GROOVE_LENGTH, projectGroove, parseGroove, rowFrames, setRowFrames, parseRowFrames, DEFAULT_TEMPO, MIN_TEMPO, MAX_TEMPO, DEFAULT_VOICES, MAX_VOICES, voiceCount, voiceLabels, resizeProjectVoices, macroPitchByte, MIN_EFFECTIVE_PITCH, MAX_EFFECTIVE_PITCH, pitchRanges, signed, pitchLabel, trackerPitchLabel, pianoKeyPitch, parsePitch,
  blankMacro, blankPattern, starterProject, newClock, copyClock, advance, advanceSong, clockAtSongRow, songPatternEnd, MAX_NOTES, MAX_SONG_ORDER, defaultSongOrder, transportTimeline,
  KEYS, keyFromText, macroEnd, hasRelease, moveLoopEnd, addRelease, removeRelease, withoutKeys, auditionPattern, projectFromJSON, cHeader, noteCell, newAudition, auditionSlot, auditionPress, auditionRelease, auditionSample, auditionStop, macroKeySlot, defaultMacroKeys, clockAtRow, unifiedPitchRange
} from './engine.mjs';
import {examples, uploadedExamples, initialProject} from './examples.mjs';
import {AudioCushion, BufferedStream} from './audio-buffer.mjs';
import {occurrenceForPattern, editOrder, orderHue, transportJump, remapLoopStart, ORDER_PALETTE, orderColors, editOrderColors, nextEmptyPattern, orderColorValid, orderColorHex} from './song-order-controls.mjs';
import {windowRows, rowTop, ensureVisibleScroll, centerScroll} from './grid-window.mjs';
import {mergeAt, mergeCells, unmergeCells, eventsBelow, tidyMerges, growBlock,cellEdge,mergedPlaybackMask,displayedMergeRange} from './cell-merges.mjs';
import {rowScale, rowHeights, shiftScale, windowScaledRows, PLAIN_ROWS, ROW_HEIGHT, ZOOMS, mergedLabelHeight, layeredLabelHeight, followsShortRow} from './row-scale.mjs';
import {ELEMENTS,withOldNoise,usesNoise,noiseSwitch,writeNoiseSwitch,MACRO_COLUMNS,hasSign,columnRelative,columnValue,showColumn,parseColumn,writeColumn,writeColumnMode,usesFullColumns,lengthenMacro} from './macro-columns.mjs';
import {flattenLanes, slotCell,slotLane,slotGroove,slotHasLanes,slotPattern,laneRows,laneUses,songSlots,storeSongSlots,editSongSlots,setSlotLane,setSlotGroove,setLaneRows,makeLaneUnique} from './song-slots.mjs';
import {compactProject,tidyJSON} from './project-file.mjs';
import {songWindow,songWindowRow,seekHistory,appendFrameHistory} from './song-window.mjs';
import {RainFrameTiles,RainCanvasTiles,RAIN_TILE_ROWS,rainTileStarts,rainNoteRuns} from './rainfall-tiles.mjs';
import {RainPitchMotion,pitchProjection,projectionRange,rainGlyphExtent,rainGlyphCenter,RAIN_PITCH_VIEWS,DEFAULT_RAIN_PITCH_VIEW,PIANO_PITCH_RANGE,fixedPitchView,fixedPitchScales,pitchMotionEnabled} from './rainfall-pitch.mjs';

import {installPanelSplitter} from './panel-split.mjs';
import {createNotesPanel, rowForTime} from './notes-panel.mjs';
import {createMixer, voiceLevel} from './mixer-panel.mjs';
import {createPlugins, importerFor, chosenOptions, acceptedFiles, IMPORTERS} from './plugins.mjs';
import {mixOf, mixGain, setMix, panned} from './mixer.mjs';

const $ = id => document.getElementById(id);
// Hot-path DOM updates must not invalidate style/layout for unchanged values.
// Changing the text node in place is cheaper than replacing it, for numbers that change every row.
const setText = (node,value) => {
  const next=String(value), only=node.firstChild;
  if (only?.nodeType===3 && only===node.lastChild && next) { if (only.data!==next) only.data=next; }
  else if (node.textContent!==next) node.textContent=next;
};
const setAttr = (node,key,value) => { const next=String(value); if(node.getAttribute(key)!==next) node.setAttribute(key,next); };
const setStyle = (node,key,value) => { const next=String(value); if(node.style.getPropertyValue(key)!==next) node.style.setProperty(key,next); };
const setValue = (node,key,value) => { if(node[key]!==value) node[key]=value; };
const setClass = (node,key,on) => { if(node.classList.contains(key)!==Boolean(on)) node.classList.toggle(key,Boolean(on)); };
const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const escape = value => String(value).replace(/[&<>"']/g, char => (
  {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]
));
const digits = (n, length = 3) => String(n).padStart(length, '0');
const macroNumber = index => formatMacroNumber(index,decimalSteps);
const macroId = index => 'M' + macroNumber(index);
const patternId = index => 'P' + digits(index + 1, 2);
const integer = text => /^-?\d+$/.test(text) ? Number(text) : NaN;
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const clone = value => structuredClone(value);
const autosaveKey = 'esp32-macro-tracker-v1-draft';
const snapshotsKey = 'esp32-macro-tracker-v1-snapshots';
const draftMetaKey='esp32-macro-tracker-draft-info';
let browserStorage;try{browserStorage=localStorage;}catch{}
const projectLibrary=createProjectLibrary({storage:browserStorage});
let draftMeta={id:libraryId(),source:'Working draft',time:new Date().toISOString(),dirty:false},loadingProject=false,damagedDraft=null,hadDraft=false;
const colors = VOICE_COLORS;
let sequenceTitleNodes=[], scopeTitleNodes=[], scopeRegisterNodes=[], rainTitleNodes=[], rainAxisNodes=[];
const chartGutter = 42;
const chartAxis = 55;
const stepHeight = ROW_HEIGHT;
// Canvas geometry is cached between actual size changes, not queried per frame.
const canvasDimensions = new WeakMap();
function measureCanvas(canvas) {
  // The rainfall uses the fractional border-box width for its CSS coordinate axis;
  // the scopes and meters have always used integer client sizes.
  const rect=canvas.id==='rainfall'?canvas.getBoundingClientRect():null;
  return {width:rect?.width??canvas.clientWidth,height:rect?.height??canvas.clientHeight};
}
const canvasSizeObserver = new ResizeObserver(entries=>{
  let chartChanged=false,scopeChanged=false;
  for(const {target} of entries){
    const size=measureCanvas(target),previous=canvasDimensions.get(target);
    if(previous&&previous.width===size.width&&previous.height===size.height)continue;
    canvasDimensions.set(target,size);
    if(target.id==='rainfall'||target.id==='rain-shared-meter'||target.classList.contains('meter-trail'))chartChanged=true;
    else scopeChanged=true;
  }
  if(chartChanged)requestPlot();
  if(scopeChanged)requestScope();
});
// Panels scrolled out of view are not painted. Playback state still advances;
// they repaint from it as soon as they come within reach.
const offscreen=new Set();
let missedScroll=false;
const noteVisibility=entries=>{
  for(const {target,isIntersecting} of entries){
    if(isIntersecting)offscreen.delete(target);else offscreen.add(target);
    target.classList.toggle('resting',!isIntersecting);
    if(target===gridPanel&&isIntersecting&&missedScroll){
      // A resting table cannot scroll. Bring the row it moved to into view now.
      missedScroll=false;
      updateGridWindow(true,gridCenterScroll(selected));
    }
  }
  transportPaintPending=currentFrame!==null;
  requestPlot();requestScope();
};
const panelObserver=new IntersectionObserver(noteVisibility,{rootMargin:'120px'});
// The three most expensive parts sit close together on a phone, so they get no extra margin.
// What the bottom bar covers is out of view too.
const exactObserver=new IntersectionObserver(noteVisibility,{rootMargin:matchMedia('(max-width: 720px)').matches?'0px 0px -52px 0px':'0px'});
const rainPanel=document.querySelector('.rain'), voiceScopePanel=$('voice-scope-panel');
panelObserver.observe(rainPanel);panelObserver.observe(voiceScopePanel);
const gridPanel=$('grid-scroll'), rainChart=$('chart-shell'), transportPanel=document.querySelector('.transport');
exactObserver.observe(gridPanel);exactObserver.observe(rainChart);panelObserver.observe(transportPanel);
// Stacked layouts (phones): the table can be out of view while Rainfall plays. It then rests, and
// catches up in one step when it comes back.
const gridResting=()=>playing&&offscreen.has(gridPanel);
function canvasSize(canvas){
  let size=canvasDimensions.get(canvas);
  if(!size){
    size=measureCanvas(canvas);
    canvasDimensions.set(canvas,size);
    canvasSizeObserver.observe(canvas,{box:'border-box'});
  }
  return size;
}
const visibleRows = () => Math.max(1, Math.ceil((canvasSize($('rainfall')).height - chartAxis) / stepHeight));
const period = () => 1000 / engineHz(project);

let project;
let snapshots = [];
let tab = 'sequence', mixerOpen = false, mixer;     // the Mixer lies over the Sequence tab, which goes on underneath
let noteEdit = false;
let macroEdit = false, macroField = 'pitch';
// Pan, phase and the ABS/REL switches beside pitch are only shown when asked for, or when a macro uses them.
let fullColumns=false;
const fullMacro=()=>fullColumns||usesFullColumns(currentMacro());
const macroFieldList=()=>fullMacro()?['pitch','duty','volume','noise','pan','phase','fine']:['pitch','duty','volume','noise'];
const macroCursorFields=()=>['mode',...macroFieldList()];
// Every macro that shares this column, so that an edit reaches all of them.
const columnMacros=field=>componentUsers(project.macros,macroIndex,field).map(i=>project.macros[i]);
let followMode = true;
let patternIndex = 0;
let selectedOrderIndex = 0;
let orderScrollLeft = 0;
let orderClipboard = null;
let macroScrollLeft = 0;
const selectedSongOrderIndex = () => occurrenceForPattern(project.songOrder, patternIndex, selectedOrderIndex);
let macroIndex = 0;
let selected = 0;
let selectedVoice = 0;
let base = 144;
let macroRainNotes=[],macroRainExtent=0;
const rainVoiceCount=()=>tab==='macro'?Math.max(VOICES.length,macroRainExtent):VOICES.length;
const rainMuted=voice=>tab==='macro'&&macroRainNotes.length?false:voiceMuted(voice);
const macroRainIdle=()=>tab==='macro'&&!macroRainNotes.length;
function rainVisualColor(voice,sample){
  if(macroRainIdle()&&sample?.macro!=null)return macroModeColor(project.macros[sample.macro]?.relative[sample.step]);
  return rainfallColor(voice,sample?.duty??0,rainfallMode,sample?.macro);
}
let compareIndex = null;
let rainfallMode = 'default';
let rainPitchView=DEFAULT_RAIN_PITCH_VIEW;
let unifiedRain = false, rainLayoutChosen = false;
let VOICES=voiceLabels(DEFAULT_VOICES);
const mutedVoices = Array(MAX_VOICES).fill(false);
let soloState = null;
const voiceMuted = voice => isMuted(mutedVoices,soloState,voice);
let chartStart = 0;
let chartOffset = 0;
let currentFrame = null;
let preview = [];
let comparePreview = [];
let previewRowStarts = [];
let compareRowStarts = [];
let previewRanges = [];
let chartGeometry;
const rainFrames=new RainFrameTiles();
let rainPitchLanes=[],rainPitchLayout=null;
const reducePitchMotion=matchMedia('(prefers-reduced-motion: reduce)');
reducePitchMotion.addEventListener('change',()=>requestPlot());
let rainCanvasTiles=null,rainBoundsKey=null,rainAxisKey=null,rainVisibleCache=null;
function invalidateRainTiles(){
  rainFrames.clear();rainBoundsKey=null;rainVisibleCache=null;
}
let chartRequest;
let transportPaintPending=false;
let statusTimer;
let storageOK = true;
let past = [];
// Bound undo/redo by materialized array values rather than by macro count.
// Large projects retain at least one snapshot, never six huge copies.
const historySize=p=>macroValues(p.macros,{unique:true})+p.patterns.reduce((n,x)=>n+x.rows.length*voiceCount(p)*4,0);
function rememberHistory(target=past){
  const size=historySize(project), budget=Math.max(size,12_000_000);
  let held=target.reduce((n,p)=>n+historySize(p),0);
  while(target.length&&(target.length>=60||held+size>budget))held-=historySize(target.shift());
  const saved=clone(project);target.push(saved);return saved;
}
let expertLimits=false;
try{expertLimits=browserStorage?.getItem('tracker-expert-limits')==='1';}catch{}
const manualLimits=()=>manualMacroLimits(project,expertLimits);
let future = [];
let clock = newClock();
let compareClock = newClock();
let frames = [];
let compareFrames = [];
let playing = false;
let transportPatternIndex = 0;
let transportCompareIndex = null;
let backgroundAudio = document.hidden;
let timelineCache = null;

// Row heights: zoomed, and in time rows as high as the row is long. Both belong to this browser, not to the song.
let timeRows=false, rowZoom=1, framesShown=false, compactView=false;     // timeRows = advanced tempo control
try{timeRows=browserStorage?.getItem('tracker-time-rows')==='1';const zoom=Number(browserStorage?.getItem('tracker-row-zoom'));if(ZOOMS.includes(zoom))rowZoom=zoom;framesShown=browserStorage?.getItem('tracker-frames-column')==='1';compactView=browserStorage?.getItem('tracker-compact-view')==='1';}catch{}
let resizing=null;                                     // rows whose edge is being dragged: {pattern, rows, frames}
// Row and macro step numbers as two hexadecimal or three decimal digits, everywhere at once.
let decimalSteps=false;
try{decimalSteps=browserStorage?.getItem('tracker-step-numbers')==='dec';}catch{}
const stepNumber=n=>formatStepNumber(n,decimalSteps);
const stepHeading=()=>'<button type="button" class="step-base" data-step-base title="Row and macro numbers are '+(decimalSteps?'decimal. Click for hexadecimal':'hexadecimal. Click for decimal')+'">'+(tab==='macro'?'Steps':'Rows')+'<br>('+(decimalSteps?'dec':'hex')+')</button>';
function toggleStepBase(){
  decimalSteps=!decimalSteps;
  try{browserStorage?.setItem('tracker-step-numbers',decimalSteps?'dec':'hex');}catch{}
  gridMode=null;
  invalidateRainTiles();render();syncChartScroll();updateTransportReadout();requestPlot();
}
const liveFrames=(pattern,groove,row)=>resizing?.pattern===pattern&&resizing.rows.includes(row)?resizing.frames??rowFrames(null,groove,row):rowFrames(pattern,groove,row);
const scaledRows=()=>tab==='sequence'&&(timeRows||rowZoom!==1);
const rowScales=new Map();                             // emptied whenever rows or grooves may have changed
function cachedScale(key,build){
  let scale=rowScales.get(key);
  if(!scale)rowScales.set(key,scale=build());
  return scale;
}
function patternHeights(pattern,slot,count){
  const groove=(slot>=0?slotGroove(project,slot):null)??projectGroove(project), plain=stepHeight*rowZoom;
  return timeRows?rowHeights(Array.from({length:count},(_,row)=>liveFrames(pattern,groove,row)),projectGroove(project),plain):Array(count).fill(Math.round(plain));
}
const zoomedRow=()=>Math.round(stepHeight*rowZoom);
const patternScale=(index,slot,looping=false)=>cachedScale('pattern '+[index,slot,looping],()=>{
  const pattern=project.patterns[index], loops=looping&&pattern.loop;
  return rowScale(patternHeights(pattern,slot,loops?pattern.loopend:pattern.rows.length),loops?pattern.loopstart:null,zoomedRow());
});
// The whole song as one list of rows. Rows are counted the way the clock counts them, through every loop.
function songScale(){
  const song=cachedScale('song',()=>{
    const starts=[], heights=[];
    project.songOrder.forEach((index,slot)=>{starts.push(heights.length);heights.push(...patternHeights(project.patterns[index],slot,songPatternEnd(project.patterns[index])));});
    const loopStart=project.songLoop?starts[project.songLoopStart??0]:null;
    return {starts,count:heights.length,loopStart,scale:rowScale(heights,loopStart,zoomedRow())};
  });
  if(currentFrame?.row==null||currentFrame.orderIndex==null)return song.scale;
  // An edit while playing can move what comes before; the row that sounds now is the one to count from.
  const place=song.starts[currentFrame.orderIndex]+currentFrame.row, counted=currentFrame.sequenceIndex;
  const expected=counted<song.count||song.loopStart===null?counted:song.loopStart+(counted-song.count)%(song.count-song.loopStart);
  if(expected===place)return song.scale;
  if(song.shifted!==place-counted){song.shifted=place-counted;song.moved=shiftScale(song.scale,song.shifted);}
  return song.moved;
}
const tableScale=()=>!scaledRows()?PLAIN_ROWS:gridSongWindow?songScale():patternScale(patternIndex,viewSlot());
const chartScale=live=>!scaledRows()?PLAIN_ROWS:!live?patternScale(patternIndex,viewSlot()):transportSongMode()?songScale():patternScale(transportPatternIndex,-1,true);
// Table rows by their index in the table, which may begin in the middle of a song.
const gridTop=index=>{const scale=tableScale(),base=gridSpanStart();return scale.y(base+index)-scale.y(base);};
const gridCenterScroll=row=>scaledRows()?gridTop(activeGridIndex(row)):centerScroll(activeGridIndex(row),stepHeight,gridFollowPad,gridViewportHeight);
function gridVisibleScroll(row,pad,scroll){
  if(!scaledRows())return ensureVisibleScroll(activeGridIndex(row),stepHeight,pad,scroll,gridViewportHeight);
  const index=activeGridIndex(row),top=pad+gridTop(index),height=Math.min(gridViewportHeight,gridTop(index+1)-gridTop(index));
  return top<scroll?top:top+height>scroll+gridViewportHeight?top+height-gridViewportHeight:scroll;
}
// One CSS rule per height in use instead of a style per row.
const heightRules=document.head.appendChild(document.createElement('style')), knownHeights=new Set();
function heightClass(height){
  if(!knownHeights.has(height)){
    knownHeights.add(height);
    heightRules.append('#tracker-rows > tr.rh-'+height+'.rh-'+height+'.rh-'+height+'{height:'+height+'px;--row:'+height+'px}');
  }
  return ' rh-'+height;
}
function changeRowView(change,anchorY=null){
  const box=$('grid-scroll'), follows=box.classList.contains('follow-active');
  // Keep the row under the pointer, or the first visible one, where it is.
  const at=anchorY??0, base=gridSpanStart(), before=tableScale();
  const index=follows?0:before.at(before.y(base)+Math.max(0,box.scrollTop+at));
  change();
  rowScales.clear();markerGeometry=null;gridRange=null;gridRowOffset=null;
  try{browserStorage?.setItem('tracker-time-rows',timeRows?'1':'0');browserStorage?.setItem('tracker-row-zoom',String(rowZoom));}catch{}
  syncRowView();
  const after=tableScale(), scroll=follows&&currentFrame?.row!=null?gridCenterScroll(currentFrame.row):Math.max(0,after.y(index)-after.y(base)-at);
  updateGridWindow(true,scroll);
  invalidateRainTiles();syncChartScroll();requestPlot();
}
function syncRowView(){
  setClass($('tracker'),'time-rows',scaledRows());
  setClass($('tracker'),'tempo-rows',tab==='sequence'&&timeRows);
  $('grid-tools').hidden=tab!=='sequence';
  setAttr($('show-frames'),'aria-pressed',framesShown);
  setAttr($('compact-view'),'aria-pressed',compactView);
  setAttr($('tempo-rows'),'aria-pressed',timeRows);
  syncMergeButton();
  const slider=$('row-zoom');
  if(slider){setValue(slider,'value',String(ZOOMS.indexOf(rowZoom)));setText($('row-zoom-value'),(rowZoom===1?'':'↺ ')+Math.round(rowZoom*100)+'%');setClass($('row-zoom-value'),'changed',rowZoom!==1);setAttr(slider,'aria-valuetext',Math.round(rowZoom*100)+' percent');}
}
const setRowZoom=(level,anchorY=null)=>{
  const next=ZOOMS[Math.max(0,Math.min(ZOOMS.length-1,level))];
  if(next!==rowZoom)changeRowView(()=>{rowZoom=next;},anchorY);
};
let seekDragging = false;
let timer;
let playOrigin = 0;
let playOriginTick = 0;
let lastPlayingRow = null;
let markerGeometry=null;
// Only the viewport plus six overscan rows is represented by real DOM cells.
// The remaining rows are two fixed-height spacers; scrolling reuses a detached pool.
let gridMode=null, gridEntry=null, gridRange=null, gridSongWindow=null, gridPoolSerial=0;
let gridRows=new Map(), gridPool=[], gridRowParts=new WeakMap();
let gridViewportHeight=0, gridFollowPad=0, gridUpdating=false;
let gridVisualOffset=0, gridVisualBody=null, appliedGridVisualOffset=NaN;
let audioMuted = false;
let audioMode = 'buffer';
let audioContext;
let voiceBuses = [];
let voiceAnalysers = [];
let mixAnalyser;
let scopeRequest = 0;
const SCOPE_WINDOWS = [2.5, 5, 10, 20, 40, 80, 160], SCOPE_DEFAULT = 20;     // milliseconds
const SCOPE_FFT = 4096;
let scopeBuffer = new Float32Array(SCOPE_FFT), scopeWindow = SCOPE_DEFAULT;
try{const saved=Number(browserStorage?.getItem('tracker-scope-window'));if(SCOPE_WINDOWS.includes(saved))scopeWindow=saved;}catch{}
let sequenceDestination;
let audioVoices = [];
let auditionVoices = [];
let previewBus;
let previewAnalyser;
let previewGainLevel = 0;
const SEQUENCE_AUDITIONS = MAX_VOICES;
const PREVIEW_POLYPHONY = 16;
const AUDITION_COUNT = SEQUENCE_AUDITIONS + PREVIEW_POLYPHONY;
let sequenceStream;
let renderClock;
let renderCompareClock;
const auditionStreams = Array(AUDITION_COUNT).fill(null);
const auditionAhead = newAudition(AUDITION_COUNT);
const auditionState = newAudition(AUDITION_COUNT);
const auditionDue = Array(AUDITION_COUNT).fill(0);
let auditionTimer, touchPiano, notesPanel;
const waves = new Map();

try {
  const stored = localStorage.getItem(autosaveKey);hadDraft=!!stored;
  try{project=initialProject(stored);}catch(error){damagedDraft=stored;project=initialProject();}
  try{const meta=JSON.parse(localStorage.getItem(draftMetaKey)??'null');if(meta?.id&&typeof meta.dirty==='boolean')draftMeta=meta;else draftMeta.dirty=!!stored&&!damagedDraft;}catch{draftMeta.dirty=!!stored&&!damagedDraft;}
  followMode = localStorage.getItem('esp32-macro-tracker-follow') !== 'false';
  const layout = localStorage.getItem('esp32-macro-tracker-unified');
  if (layout === 'true') unifiedRain = true;
  rainLayoutChosen=layout==='true'||layout==='false';
  if (localStorage.getItem('esp32-macro-tracker-audio') === 'oscillator') audioMode = 'oscillator';
  const savedRainfallMode = localStorage.getItem('esp32-macro-tracker-rainfall-color');
  if (['default','voice','duty','macro'].includes(savedRainfallMode)) rainfallMode = savedRainfallMode;
  const savedPitchView=localStorage.getItem('esp32-macro-tracker-pitch-view');
  if(savedPitchView==='byte')rainPitchView='piano'; // migrate the old fixed byte view
  else if(RAIN_PITCH_VIEWS.includes(savedPitchView))rainPitchView=savedPitchView;
  const saved = localStorage.getItem(snapshotsKey);
  if (saved) {
    snapshots = JSON.parse(saved).flatMap(snapshot => {
      try { return [{time: String(snapshot.time), project: projectFromJSON(snapshot.project)}]; }
      catch { return []; }
    });
  }
} catch {
  storageOK = false;
}
project ??= initialProject();
VOICES=voiceLabels(voiceCount(project));
clock=newClock(VOICES.length);compareClock=newClock(VOICES.length);

const currentPattern = () => project.patterns[patternIndex];
// In a song the table shows what the selected slot plays: some voices may take their column from another
// pattern. In Pattern mode, or for a pattern that no slot plays, it is just the pattern (slot -1).
const viewSlot = () => {
  const slot = songMode() ? gridSongWindow?.segments.find(s=>s.active)?.orderIndex ?? selectedSongOrderIndex() : -1;
  return project.songOrder[slot] === patternIndex ? slot : -1;
};
function cellPlace(row, voice) {
  const slot = viewSlot();
  return slot < 0 ? {pattern: patternIndex, row, copy: false, silent: false} : slotCell(project, slot, row, voice);
}
// The merged cell around a cell, in rows of the table. A lane that repeats repeats its merges.
function mergeOf(row,voice){
  const at=cellPlace(row,voice);
  if(at.silent)return null;
  const merge=mergeAt(project.patterns[at.pattern],at.row,voice);
  return merge&&{row:row-at.row+merge.row,rows:merge.rows};
}
const mergeTop=(row,voice)=>mergeOf(row,voice)?.row??row;
// One cell up or down: a merged cell counts as one.
function cellStep(row,voice,direction){
  const merge=mergeOf(row,voice), next=direction>0?(merge?merge.row+merge.rows:row+1):(merge?.row??row)-1;
  return next<0||next>=activeGridCount()?mergeTop(row,voice):mergeTop(next,voice);
}
const cellAt = (row, voice) => {
  const at = cellPlace(row, voice);
  return at.silent ? null : project.patterns[at.pattern].rows[at.row]?.[voice] ?? null;
};
// Edits go to the pattern that the cell comes from; repeated rows change together with their original.
function editCell(row, voice, next) {
  row = mergeTop(row, voice);
  const at = cellPlace(row, voice);
  if (at.silent) return note('Voice ' + (voice + 1) + ' has ended here: ' + patternId(at.pattern) + ' plays once. Choose Loop or more rows in Per voice.');
  update(() => {project.patterns[at.pattern].rows[at.row][voice] = next;}, false);
  if (slotHasLanes(project, viewSlot())) updateGridWindow(true);
}
const currentMacro = () => project.macros[macroIndex];
const bankItems = () => tab === 'sequence' ? project.patterns : project.macros;
const itemIndex = () => tab === 'sequence' ? patternIndex : macroIndex;
const rowCount = () => tab === 'sequence' ? currentPattern().rows.length : macroEnd(currentMacro());
const chartCursor = frame => tab === 'sequence' ? frame?.row : frame?.voices[selectedVoice]?.step;
const playbackSpeed = () => tab === 'sequence' ? slotGroove(project, viewSlot()) ?? projectGroove(project) : 1;
const playbackTempo = () => tab === 'sequence' ? project.tempo : DEFAULT_TEMPO;
const seqFields = ['base','macro','volume'], compactFields=['base'];
const visibleSeqFields=()=>compactView?compactFields:seqFields;
const seqStride=()=>visibleSeqFields().length;
const noteLabel = cell => cell?.key ? KEYS[cell.key] : cell?.base != null ? trackerPitchLabel(cell.base) : '';
const displayVolume = v => volumeNumber(v,decimalSteps);
function editSequenceCell(existing, field, value) {
  const next = existing ? {...existing} : {base:null,macro:null};
  if (field !== 'volume' && value != null || field === 'base') delete next.key;
  if (field === 'base') {
    if (Object.hasOwn(KEYS, value ?? '')) return {base:null, macro:null, key:value, ...(next.volume != null ? {volume:next.volume} : {})};
    next.base = value;
    if (value == null && project.autoMacro) next.macro=null;
    else if (next.macro == null && project.autoMacro) next.macro=macroIndex;
  } else if (field === 'macro') {
    next.macro=value;                                  // without a note it starts on the pitch that the voice has
  } else if (value == null) delete next.volume;
  else next.volume=value;
  return next.base == null && next.macro == null && next.volume == null && !next.key ? null : next;
}
function parseInlineVolume(text) {
  const value=inlineVolumeFromText(text,decimalSteps);
  if (!Number.isInteger(value)) throw new Error('Volume must be '+(decimalSteps?'0–15 decimal':'one hex digit, 0–F')+' (optional v prefix).');
  return value;
}
const songMode = () => tab === 'sequence' && project.playMode === 'song';
const transportSongMode = () => project.playMode === 'song';
let noiseModeActive=project.macros.some(usesNoise);
const previewUsesBuffer = () => audioMode === 'buffer' || engineHz(project)>60 || noiseModeActive;
function refreshNoiseMode(){
  const before=previewUsesBuffer();
  noiseModeActive=project.macros.some(usesNoise);
  if(before!==previewUsesBuffer()){
    silence(true);stopAuditions();disposeOscillators();rebaseWallClock();
    if(playing)enableAudio();
  }
}
const sequenceUsesBuffer = () => previewUsesBuffer() || backgroundAudio;
// Transport is independent of which editor is visible. Macro keys audition
// separately while the sequence continues on its own clock.
const advancePlayback = state => transportSongMode()
  ? advanceSong(state, project, projectGroove(project))
  : advance(state, project.patterns[transportPatternIndex], project.macros, projectGroove(project), null, project.tempo);
const advanceComparison = state => transportCompareIndex === null || transportSongMode() ? null
  : advance(state, project.patterns[transportCompareIndex], project.macros, projectGroove(project), null, project.tempo);
const plotRow = frame => tab === 'sequence' ? frame.sequenceIndex : frame.tick;
const plotFraction = frame => tab === 'sequence' ? frame.frameInRow / frame.rowFrames : 0;
const plotHeight = frame => tab === 'sequence' ? stepHeight / frame.rowFrames : stepHeight;
const playbackPattern = (index = itemIndex()) => {
  if(tab==='sequence')return index===patternIndex&&viewSlot()>=0?slotPattern(project,viewSlot()):project.patterns[index];
  // The steps of its release come after the loop, as if the key went up there.
  const withRelease=pattern=>{const macro=project.macros[index];if(hasRelease(macro)){while(pattern.rows.length<macro.loopend)pattern.rows.push(pattern.rows[0].map(()=>null));pattern.rows.push(pattern.rows[0].map(cell=>cell&&{base:null,macro:null,key:'off'}));}return pattern;};
  if(!macroRainNotes.length)return withRelease(auditionPattern(base,index,selectedVoice,VOICES.length));
  const pattern=blankPattern('',1,rainVoiceCount());pattern.loop=false;
  for(const note of macroRainNotes)pattern.rows[0][note.lane]={base:note.base,macro:index};
  return withRelease(pattern);
};

function note(message) {
  clearTimeout(statusTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  statusTimer = setTimeout(() => { $('toast').hidden = true; }, 3400);
}

function writeDraft(markDirty=!loadingProject) {
  if(markDirty){draftMeta.dirty=true;draftMeta.time=new Date().toISOString();}
  try {
    if(damagedDraft)throw new Error('Unreadable original draft remains protected.');
    localStorage.setItem(autosaveKey,JSON.stringify(compactProject(project)));
    localStorage.setItem(draftMetaKey,JSON.stringify(draftMeta));
    storageOK=true;
  }catch{
    storageOK=false;
    const time=draftMeta.time;
    projectLibrary.put(projectEntry('recovery',project,{id:'recovery:current',source:'Autosave fallback',time}),packProject(project))
      .then(()=>{if(draftMeta.time===time){storageOK=true;showStorage();}}).catch(()=>{});
  }
  showStorage();
}
function showStorage() {
  $('storage-status').lastElementChild.textContent = storageOK ? 'Saved in this browser' : 'Browser storage unavailable';
}

async function saveSnapshot() {
  const savedProject=clone(project),time=new Date().toISOString(),before=draftMeta.time;
  try {
    await projectLibrary.put(projectEntry('saved',savedProject,{id:'saved:'+libraryId(),source:'Manual save',time}),packProject(savedProject));
  }catch{
    const next=[{time,project:savedProject},...snapshots];
    try{localStorage.setItem(snapshotsKey,JSON.stringify(next.map(item=>({...item,project:compactProject(item.project)}))));snapshots=next;}
    catch{note('Browser storage is full or unavailable. Export a project file to keep a copy.');return;}
  }
  if(draftMeta.time===before){draftMeta.dirty=false;writeDraft(false);}
  note('Saved a project version in this browser.');
}

function clampSelection() {
  patternIndex = Math.min(patternIndex, project.patterns.length - 1);
  macroIndex = Math.min(macroIndex, project.macros.length - 1);
  selected = Math.min(selected, rowCount() - 1);
  selectedVoice=Math.min(selectedVoice,voiceCount(project)-1);
  chartStart = Math.min(chartStart, maxChartStart());
  if (compareIndex === itemIndex() || compareIndex >= bankItems().length) compareIndex = null;
}

function update(change, full = true) {
  trimSequenceBuffer();
  const saved=rememberHistory();
  future = [];
  try{change();ensureMacroBudget(project.macros);}catch(error){project=saved;past.pop();note(error.message);render();return;}
  project.patterns.forEach(tidyMerges);
  refreshNoiseMode();updateAudioModeButton();
  timelineCache = null;rowScales.clear();
  clampSelection();
  writeDraft();
  if (full) render();
  else {
    updateButtons();
    refreshPlot();
  }
}

// Steps that only moved the mixer: undoing them does not stop the music.
const mixerSteps = new WeakSet();
function restore(backward) {
  if(notesPanel?.isEditing())return note('Finish or cancel the song notes before undoing or redoing.');
  const source = backward ? past : future;
  if (!source.length) return;
  const target = backward ? future : past;
  rememberHistory(target);
  const onlyMixer = mixerSteps.has(source.at(-1));
  if (onlyMixer) mixerSteps.add(target.at(-1));
  project = source.pop();
  orderClipboard = null;
  timelineCache = null;rowScales.clear();
  if (onlyMixer) {trimSequenceBuffer(); syncVoiceGains(true);} else resetTransport(false);
  clampSelection();
  writeDraft();
  render();
}

const openTab = () => mixerOpen ? 'mixer' : tab;
function setTab(next) {
  if (openTab() === next) return;
  if (next === 'mixer') {if (tab !== 'sequence') setTab('sequence'); noteEdit = false; mixerOpen = true; render(); return;}
  if (mixerOpen) {mixerOpen = false; if (tab === next) {render(); return;}}
  stopAuditions();
  tab = next;
  if (next === 'sequence' && currentFrame?.patternIndex != null && followMode) patternIndex = currentFrame.patternIndex;
  lastPlayingRow = null;
  if (tab !== 'sequence') noteEdit = false;
  if (tab !== 'macro') macroEdit = false;
  selected = 0;
  chartStart = 0;
  chartOffset = 0;
  compareIndex = null;
  $('grid-scroll').scrollTop = 0;
  render();
  if (tab === 'macro') {if(macroEdit)focusMacroCell(selected,macroField);else $('piano-audition')?.focus({preventScroll:true});}
}

function selectItem(index) {
  if (tab === 'sequence') { resetTransport(false); timelineCache = null;rowScales.clear(); } else stopAuditions();
  if (tab === 'sequence') patternIndex = index;
  else macroIndex = index;
  selected = 0;
  chartStart = 0;
  chartOffset = 0;
  $('grid-scroll').scrollTop = 0;
  clampSelection();
  render();
  if (tab === 'macro') {if(macroEdit)focusMacroCell(selected,macroField);else $('piano-audition')?.focus({preventScroll:true});}
}

function changeBank(copy) {
  const items = bankItems();
  const most = tab === 'sequence' ? MAX_BANK : manualLimits().bank;
  if (items.length >= most) return note(tab==='macro'&&!expertLimits?'Enable Advanced → Expert limits to add more than 256 macros.':'This bank is full ('+most+' entries).');
  const index = items.length;
  const label = tab === 'sequence' ? 'Pattern ' + digits(index + 1, 2) : 'Macro ' + macroNumber(index);
  const source = items[itemIndex()];
  if(tab==='macro'&&copy&&macroEnd(source)>256&&!expertLimits)return note('Enable Advanced → Expert limits to duplicate a long macro.');
  const entry = copy
    ? {...clone(source), ...(tab==='macro'?{bankHue:macroBankHue(source,itemIndex())}:{}), name: source.name.slice(0, 74) + ' copy'}
    : tab === 'sequence' ? blankPattern(label, source.rows.length,VOICES.length) : blankMacro(label, expertLimits?source.loopend:Math.min(256,source.loopend));
  if(tab==='macro')try{ensureMacroBudget([...project.macros,entry]);}catch(error){return note(error.message);}
  const previous = itemIndex();
  if (tab === 'sequence') resetTransport(false); else stopAuditions();
  update(() => {
    items.push(entry);
    if (tab === 'sequence') {
      patternIndex = index;
      if (project.songOrder.length < MAX_SONG_ORDER) {project.songOrder.push(index);project.songOrderColors?.push(null);project.songSlots?.push(null);}
    } else macroIndex = index;
    compareIndex = copy && !songMode() ? previous : null;
    selected = 0;
    chartStart = 0;
    chartOffset = 0;
    $('grid-scroll').scrollTop = 0;
  });
}

// Disclosure preferences are UI-only; never stored in the song.
const advancedOpen=new Set();
try{fullColumns=browserStorage?.getItem('tracker-macro-columns')==='1';}catch{}
try{for(const id of JSON.parse(browserStorage?.getItem('tracker-advanced-panels')??'[]'))advancedOpen.add(id);}catch{}
function advancedPanel(id,label,body){
  return `<details class="advanced-panel" id="${id}" data-advanced-panel ${advancedOpen.has(id)?'open':''}><summary class="button">${label}</summary><div class="advanced-content">${body}</div></details>`;
}
function bindAdvancedPanels(root){
  root.querySelectorAll('[data-advanced-panel]').forEach(el=>el.addEventListener('toggle',()=>{
    if(!el.isConnected)return;
    if(el.open)advancedOpen.add(el.id);else advancedOpen.delete(el.id);
    try{browserStorage?.setItem('tracker-advanced-panels',JSON.stringify([...advancedOpen]));}catch{}
  }));
}
function renderControls() {
  // The previous macro toolbar was moved outside editor-controls. Remove its
  // bank before rebuilding so the selector IDs and handlers remain unique.
  $('song-controls').querySelector('.macro-bank-actions > .bank')?.remove();
  const headerSelector=$('macro-header-selector');headerSelector.replaceChildren();headerSelector.hidden=tab!=='macro';
  const items = bankItems();
  const current = items[itemIndex()];
  const seq = tab === 'sequence';
  const itemName = seq ? 'pattern' : 'macro';
  const numberBound=(id,label,value,title)=>`<div class="bound-control"><label for="${id}">${label}</label><div class="bound-stepper"><input id="${id}" type="text" inputmode="numeric" value="${value}" title="${title}" maxlength="5"><div class="bound-arrows"><button type="button" data-bound="${id}" data-delta="1" aria-label="Increase ${label.toLowerCase()}" title="Increase ${label.toLowerCase()}">▴</button><button type="button" data-bound="${id}" data-delta="-1" aria-label="Decrease ${label.toLowerCase()}" title="Decrease ${label.toLowerCase()}">▾</button></div></div></div>`;
  $('editor-controls').innerHTML = `
    <div class="bank">
      ${seq ? '<label class="editing-label" id="editing-label" for="bank">Editing</label>' : ''}<select id="bank" class="field-control" aria-label="${seq ? 'Pattern to edit' : itemName}"><option value="" disabled>${seq ? 'Pattern' : 'Macro'}</option>${items.map((entry, i) => `
        <option value="${i}" ${i === itemIndex() ? 'selected' : ''}>${seq ? 'P' + digits(i + 1, 2) : macroId(i)} · ${escape(entry.name)}</option>`).join('')}</select>
      <button id="new-item" class="icon subtle" aria-label="New ${itemName}" title="New ${itemName}">${icon('plus')}</button>
      <button id="copy-item" class="icon subtle" aria-label="Duplicate ${itemName}" title="Duplicate ${itemName}">${icon('copy')}</button>
      <button id="rename-item" class="icon subtle" aria-label="Rename ${itemName}" title="Rename ${itemName}">${icon('edit')}</button>
    </div>
    ${!seq ? `<div class="macro-rate-control"><span>Rate</span><div class="rate-segments" id="macro-rate" role="group" aria-label="Macro rate" title="Engine ticks per macro step">${[...MACRO_RATES].reverse().map(r=>`<button type="button" data-rate="${r}" aria-pressed="${macroRate(current)===r}" title="One macro step every ${1/r} engine tick${r===1?'':'s'}">1/${1/r}</button>`).join('')}</div></div>` : ''}
    <div class="bounds">
      ${seq ? numberBound('length','Length',current.rows.length,'Pattern length in rows') : ''}

      <div class="pattern-loop-bounds" id="pattern-loop-bounds" ${seq&&!showPatternLoopControls(project.playMode,current)?'hidden':''}>
        ${numberBound('loopstart','Loop start',current.loopstart,'First step of loop, inclusive')}
        ${numberBound('loopend','Loop end',current.loopend,'End of loop, exclusive')}
        ${!seq&&hasRelease(current)?numberBound('releaseloop','Release loop',current.releaseloop,'First step of the loop that goes round after the key went up, inclusive')+numberBound('releaseend','Release end',current.releaseend,'End of the release and its loop, exclusive'):''}
        ${seq ? `<button id="loop" class="icon" aria-label="Loop sequence" title="Loop sequence" aria-pressed="${current.loop}">${icon('loop')}</button>` : ''}
      </div>
    </div>
    ${!seq ? advancedPanel('macro-expert','Advanced',`<label class="check-control" title="Every trigger of this macro starts its wave from the beginning. Voices with the same note on the same row then stay exactly in phase. Off: the wave runs on, which is softer for held and overlapping notes."><input type="checkbox" id="macro-reset-phase" ${current.resetPhase?'checked':''}> Reset phase on trigger</label>
      <label class="check-control" title="More columns in the macro table. Always shown for a macro that uses them."><input type="checkbox" id="macro-full-columns" ${fullMacro()?'checked':''}> Pan, phase, fine and ABS/REL columns</label>
      <label class="check-control" title="Unlock manual creation of up to 1,024 macros and 16,384 steps per macro. Existing imports are never shortened."><input type="checkbox" id="macro-expert-limits" ${expertLimits?'checked':''}> Expert limits</label>`) : ''}`;
  $('macro-expert-limits')?.addEventListener('change',event=>{expertLimits=event.target.checked;try{browserStorage?.setItem('tracker-expert-limits',expertLimits?'1':'0');}catch{}renderControls();});
  $('bank').addEventListener('change', event => selectItem(Number(event.target.value)));
  $('new-item').addEventListener('click', () => changeBank(false));
  $('copy-item').addEventListener('click', () => changeBank(true));
  $('rename-item').addEventListener('click', () => {const entry=bankItems()[itemIndex()];rename('Rename '+itemName,entry.name,name=>{if(name!==entry.name)update(()=>{entry.name=name;});});});
  for (const field of seq ? ['length', 'loopstart', 'loopend'] : ['loopstart', 'loopend', ...(hasRelease(current) ? ['releaseloop', 'releaseend'] : [])]) {
    $(field).addEventListener('change', event => changeBound(event.target));
    $(field).addEventListener('keydown', event => {
      if (event.key === 'Enter') event.target.blur();
      if(event.key==='ArrowUp'||event.key==='ArrowDown') {
        event.preventDefault();event.stopPropagation();
        stepBound(field,event.key==='ArrowUp'?1:-1);
      }
    });
  }
  $('editor-controls').querySelectorAll('[data-bound]').forEach(button=>button.addEventListener('click',()=>stepBound(button.dataset.bound,Number(button.dataset.delta))));
  syncBoundSteppers();
  const changeRate=rate=>{
    if(!MACRO_RATES.includes(rate)||macroRate(current)===rate)return;
    stopAuditions();
    update(()=>{current.rate=rate;});
    $('macro-rate')?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  };
  if(!seq)bindAdvancedPanels($('editor-controls'));
  $('macro-full-columns')?.addEventListener('change',event=>{
    fullColumns=event.target.checked;
    if(!fullColumns&&fullMacro()){event.target.checked=true;note('This macro uses these columns, so they stay visible.');}
    try{browserStorage?.setItem('tracker-macro-columns',fullColumns?'1':'');}catch{}
    renderGrid();
  });
  $('macro-reset-phase')?.addEventListener('change',event=>{
    stopAuditions();
    update(()=>{if(event.target.checked)current.resetPhase=true;else delete current.resetPhase;});
    $('macro-reset-phase')?.focus({preventScroll:true});
  });
  $('macro-rate')?.addEventListener('click',event=>{
    const button=event.target.closest('button[data-rate]');
    if(button)changeRate(Number(button.dataset.rate));
  });
  $('macro-rate')?.addEventListener('keydown',event=>{
    const button=event.target.closest('button[data-rate]');
    if(!button || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const rates=[...MACRO_RATES].reverse(), at=rates.indexOf(Number(button.dataset.rate));
    const i=event.key==='Home'?0:event.key==='End'?rates.length-1:Math.max(0,Math.min(rates.length-1,at+(event.key==='ArrowLeft'?-1:1)));
    changeRate(rates[i]);
  });
  $('loop')?.addEventListener('click', () => {
    const wasRunning = playing;
    if (!wasRunning) resetTransport(false);
    update(() => { const entry=currentPattern();entry.loop=!entry.loop; });
    $('loop').focus();
  });
  if (seq) renderSongControls(); else {
    headerSelector.append($('bank'));
    renderMacroBank();
  }
  renderEditorFooter();
  renderNoteOptions();
}

let macroClipboard=null, bankClipboard=null, suppressMacroClickUntil=0;

function editMacroBank(edit, message) {
  // Validate on a private copy before touching the running project. Restore
  // the audible row after changing IDs so buffered clocks never use old IDs.
  const next=clone(project);
  let nextIndex;
  try {nextIndex=edit(next);projectFromJSON(next);}
  catch(error){note(error.message);return;}
  if(playing)runClock();
  const wasPlaying=playing, frame=currentFrame, oldPattern=transportPatternIndex;
  resetTransport(false);
  update(()=>{
    project=next;macroIndex=Math.max(0,Math.min(project.macros.length-1,nextIndex??macroIndex));
    compareIndex=null;selected=0;chartStart=0;chartOffset=0;
  });
  if(frame?.row!=null){
    if(transportSongMode())seekToOrderRow(frame.orderIndex??0,frame.row,wasPlaying);
    else {patternIndex=oldPattern;seekToPatternRow(frame.row,wasPlaying);}
  } else if(wasPlaying&&!frame)resumeTransport();
  if(message)note(typeof message==='function'?message():message);
}

function moveMacroEntry(from,target,kind) {
  let order;
  try{order=bankOrder(project.macros.length,from,target,kind);}catch(error){note(error.message);return;}
  if(order.every((id,i)=>id===i))return;
  editMacroBank(next=>remapBank(next,order).get(from),kind==='swap'?'Macros swapped; all song references updated.':'Macro moved; all song references updated.');
}

function deleteCurrentMacro() {
  const id=macroIndex, usage=macroUsage(project,id);
  if(project.macros.length<=1)return note('Keep at least one macro.');
  openDialog('Delete '+macroId(id),`<p>Delete <strong>${escape(project.macros[id].name)}</strong>? Used by ${usage.triggers} sequence triggers, ${usage.releases} release links and ${usage.keys} shortcuts.</p>
    <label>References <select id="delete-macro-replacement"><option value="">Clear links; notes become pitch-only (the previous sound can continue)</option>${project.macros.map((m,i)=>i===id?'':`<option value="${i}">Replace with ${macroId(i)} · ${escape(m.name)}</option>`).join('')}</select></label>
    <div class="dialog-actions"><button type="button" class="button" id="cancel-macro-delete">Cancel</button><button type="button" class="button" id="confirm-macro-delete">Delete macro</button></div>`);
  $('cancel-macro-delete').onclick=()=>$('dialog').close();
  $('confirm-macro-delete').onclick=()=>{
    const value=$('delete-macro-replacement').value,replacement=value===''?null:Number(value);
    $('dialog').close();
    editMacroBank(next=>{deleteMacro(next,id,replacement);return Math.min(id,next.macros.length-1);},'Macro deleted; remaining IDs and references remapped. Undo is available.');
  };
}
function swapCurrentMacro() {
  if(project.macros.length<2)return;
  const from=macroIndex;
  openDialog('Swap macro',`<label>Swap ${macroId(from)} with <select id="swap-macro-target">${project.macros.map((m,i)=>i===from?'':`<option value="${i}">${macroId(i)} · ${escape(m.name)}</option>`).join('')}</select></label><div class="dialog-actions"><button id="confirm-macro-swap" class="button">Swap</button></div>`);
  $('confirm-macro-swap').onclick=()=>{const to=Number($('swap-macro-target').value);$('dialog').close();moveMacroEntry(from,to,'swap');};
}
function copyMacroData(kind) {
  const data=kind==='macro'?singlePayload(project,macroIndex):bankPayload(project);
  if(kind==='macro')macroClipboard=data;else bankClipboard=data;
  // Internal clipboard always works, including browsers denying the system clipboard.
  note(kind==='macro'?'Macro copied.':'Macro bank copied.');
  try{navigator.clipboard?.writeText(JSON.stringify(data))?.catch(()=>{});}catch{}
}
async function pasteMacroData(kind) {
  let data=null;
  try{const text=await navigator.clipboard?.readText();if(text){const raw=JSON.parse(text);if(raw?.kind===(kind==='macro'?'macro':'macro-bank'))data=raw;}}catch{}
  data??=kind==='macro'?macroClipboard:bankClipboard;
  if(data){if(kind==='macro')confirmPasteMacro(data);else chooseBankImport(data);return;}
  openDialog(kind==='macro'?'Paste macro JSON':'Paste macro bank JSON',`<p>Copy from the tracker or paste saved JSON here.</p><textarea id="macro-json-text" rows="8" aria-label="Macro JSON"></textarea><div class="dialog-actions"><button id="apply-macro-json" class="button">Continue</button></div>`);
  $('apply-macro-json').onclick=()=>{try{const raw=JSON.parse($('macro-json-text').value);$('dialog').close();if(kind==='macro')confirmPasteMacro(raw);else chooseBankImport(raw);}catch(error){note(error.message);}};
}
function confirmPasteMacro(data) {
  const id=macroIndex;
  openDialog('Paste into '+macroId(id),`<p>Replace this macro’s contents? Every sequence reference to ${macroId(id)} keeps its index. Undo is available.</p><div class="dialog-actions"><button id="confirm-macro-paste" class="button">Paste macro</button></div>`);
  $('confirm-macro-paste').onclick=()=>{let missing=false;$('dialog').close();editMacroBank(next=>{missing=pasteMacro(next,id,data).releaseMissing;return id;},()=>missing?'Macro pasted; no matching release macro found, so the release link was cleared.':'Macro pasted.');};
}
function chooseBankImport(raw) {
  let data;
  try{data=parseBankPayload(raw);}catch(error){note(error.message);return;}
  openDialog('Import macro bank',`<p>${data.macros.length} macros. Append to protect the existing song, or replace the bank and keep existing sequence indices. A replacement may change the song's sounds and is rejected if an index would be missing.</p>
    <div class="dialog-actions"><button id="append-macro-bank" class="button play" ${data.macros.length+project.macros.length>MAX_MACROS?'disabled':''}>Append bank</button><button id="replace-macro-bank" class="button">Replace bank</button></div>`);
  $('append-macro-bank').onclick=()=>{$('dialog').close();editMacroBank(next=>appendBank(next,data),'Macro bank appended; existing references unchanged.');};
  $('replace-macro-bank').onclick=()=>{$('dialog').close();editMacroBank(next=>replaceBank(next,data),'Macro bank replaced. Undo is available.');};
}
function importMacroBankFile() {
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
  input.hidden=true;document.body.append(input);
  input.oncancel=()=>input.remove();
  input.onchange=async()=>{const file=input.files?.[0];input.remove();if(!file)return;
    if(file.size>8*1024*1024)return note('Macro bank must be under 8 MB.');
    try{chooseBankImport(JSON.parse(await file.text()));}catch(error){note('Invalid macro bank JSON: '+error.message);}
  };input.click();
}

function renderMacroBank() {
  const bar = $('song-controls');
  const oldOrder = $('song-order-strip'), oldMacros = $('macro-bank-strip');
  if (oldOrder) orderScrollLeft = oldOrder.scrollLeft;
  if (oldMacros) macroScrollLeft = oldMacros.scrollLeft;
  // Move the existing selector and its controls rather than duplicating their
  // event handlers or creating an independent macro selection state.
  const bank = $('editor-controls').querySelector('.bank');
  bar.setAttribute('aria-label','Macro bank selector');
  bar.innerHTML = `<h2 class="order-heading">Macro bank</h2>
    <span class="macro-bank-position">${macroId(macroIndex)} · ${project.macros.length} macros</span>
    ${advancedPanel('macro-advanced','Bank actions',`<div class="macro-tool-group macro-global-tools" aria-label="Whole macro bank actions"><button class="button" id="copy-macro-bank">Copy bank</button><button class="button" id="paste-macro-bank">Paste bank</button><button class="button" id="export-macro-bank">Export bank</button><button class="button" id="import-macro-bank">Import bank</button></div>`)}
    <div class="song-order-editor">
      <div class="order-strip" id="macro-bank-strip" role="group" aria-label="Available macros" title="Drag onto a macro to swap, or between macros to reorder. All song references follow.">
        ${project.macros.map((macro,i)=>`<button type="button" class="order-cell macro-bank-cell" draggable="false" data-macro-index="${i}" style="--order-hue:${macroBankHue(macro,i).toFixed(1)}${macro.bankColor?';--order-custom:'+macro.bankColor:''}" title="${macroId(i)} · ${escape(macro.name)}" aria-label="${macroId(i)} · ${escape(macro.name)}" aria-pressed="${i===macroIndex}" tabindex="${i===macroIndex?0:-1}"><span>${macroId(i)}</span><small>${macro.loopend} stp</small></button>`).join('')}
      </div>
      <div class="macro-bank-actions order-actions" aria-label="Macro bank tools">
        <button class="button" id="copy-current-macro" title="Copy macro">Copy</button><button class="button" id="paste-current-macro" title="Paste macro">Paste</button>
        <div class="order-actions-right"><details class="order-palette" id="macro-palette"><summary class="button" aria-label="Macro color palette"><span class="order-swatch" style="background:${macroBankColor(project.macros[macroIndex],macroIndex)}"></span> Color</summary><div class="order-palette-popover" role="group" aria-label="Choose macro color">${ORDER_PALETTE.map(color=>'<button type="button" class="palette-swatch" data-color="'+color+'" style="--swatch:'+color+'" aria-label="Color '+color+'"></button>').join('')}<button type="button" class="button" id="macro-color-auto">Auto</button><label class="order-custom-color">Custom <input type="color" id="macro-color-custom" aria-label="Custom macro color" value="${macroBankColor(project.macros[macroIndex],macroIndex)}"></label></div></details><button class="icon order-arrow" id="macro-move-left" title="Move selected macro left" aria-label="Move selected macro left" ${macroIndex===0?'disabled':''}>‹</button><button class="icon order-arrow" id="macro-move-right" title="Move selected macro right" aria-label="Move selected macro right" ${macroIndex===project.macros.length-1?'disabled':''}>›</button><button class="button" id="macro-swap" ${project.macros.length<2?'disabled':''}>Swap…</button><button class="button" id="delete-current-macro" ${project.macros.length<=1?'disabled':''}>Delete</button></div>
      </div>
    </div>`;
  bar.querySelector('.macro-bank-actions').prepend(bank);
  bindAdvancedPanels(bar);
  for(const [id,label] of [['new-item','+ New'],['copy-item','Duplicate']]){
    const button=$(id);button.className='button';button.textContent=label;
  }
  const strip = $('macro-bank-strip');
  $('copy-current-macro').onclick=()=>copyMacroData('macro');
  $('paste-current-macro').onclick=()=>pasteMacroData('macro');
  $('delete-current-macro').onclick=deleteCurrentMacro;
  $('macro-move-left').onclick=()=>moveMacroEntry(macroIndex,macroIndex-1,'swap');
  $('macro-move-right').onclick=()=>moveMacroEntry(macroIndex,macroIndex+1,'swap');
  $('macro-swap').onclick=swapCurrentMacro;
  const setMacroColor=color=>{
    if(!orderColorValid(color))return;
    const macro=project.macros[macroIndex];
    if((macro.bankColor??null)===color)return;
    rememberHistory();future=[];
    macro.bankHue=macroBankHue(macro,macroIndex);
    if(color)macro.bankColor=color;else delete macro.bankColor;
    writeDraft();updateButtons();
    const cell=$('macro-bank-strip')?.children[macroIndex];
    if(color)cell?.style.setProperty('--order-custom',color);else cell?.style.removeProperty('--order-custom');
    $('macro-palette').querySelector('.order-swatch').style.background=macroBankColor(macro,macroIndex);
    $('macro-color-custom').value=macroBankColor(macro,macroIndex);
    $('macro-palette').open=false;
  };
  $('macro-palette').querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>setMacroColor(b.dataset.color));
  $('macro-color-auto').onclick=()=>setMacroColor(null);
  $('macro-color-custom').onchange=e=>setMacroColor(e.target.value);

  $('copy-macro-bank').onclick=()=>copyMacroData('bank');
  $('paste-macro-bank').onclick=()=>pasteMacroData('bank');
  $('export-macro-bank').onclick=()=>download(tidyJSON(bankPayload(project))+'\n','-macros.json','application/json');
  $('import-macro-bank').onclick=importMacroBankFile;
  let drag=null,dropTarget=null,dropCell=null;
  const clearDrop=()=>{dropCell?.classList.remove('macro-drop-before','macro-drop-after','macro-drop-swap');dropCell=null;dropTarget=null;};
  const setDrop=(cell,cls,target,kind)=>{dropCell=cell;cell?.classList.add(cls);dropTarget={target,kind};};
  const chooseDrop=x=>{
    clearDrop();
    let hit=null;
    for(const cell of strip.children){
      const r=cell.getBoundingClientRect();
      if(x<r.left){setDrop(cell,'macro-drop-before',Number(cell.dataset.macroIndex),'insert');return;}
      if(x<=r.right){hit={cell,r};break;}
    }
    if(!hit){if(strip.lastElementChild)setDrop(strip.lastElementChild,'macro-drop-after',project.macros.length,'insert');return;}
    const {cell,r}=hit, index=Number(cell.dataset.macroIndex),part=(x-r.left)/Math.max(1,r.width);
    if(part<.25)setDrop(cell,'macro-drop-before',index,'insert');
    else if(part>.75)setDrop(cell,'macro-drop-after',index+1,'insert');
    else setDrop(cell,'macro-drop-swap',index,'swap');
  };
  strip.addEventListener('pointerdown',event=>{
    const cell=event.target.closest('[data-macro-index]');
    // Keep native horizontal scrolling on touch; move/swap buttons provide
    // the same operations without requiring a drag on touch screens.
    if(!cell||event.button!==0||event.pointerType==='touch')return;
    drag={id:event.pointerId,from:Number(cell.dataset.macroIndex),x:event.clientX,y:event.clientY,active:false};
  });
  strip.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    if(!drag.active){
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
      drag.active=true;strip.setPointerCapture(event.pointerId);strip.classList.add('macro-dragging');
    }
    event.preventDefault();chooseDrop(event.clientX);
    const edge=strip.getBoundingClientRect();
    if(event.clientX<edge.left+24)strip.scrollLeft-=12;
    else if(event.clientX>edge.right-24)strip.scrollLeft+=12;
  });
  strip.addEventListener('pointerup',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const from=drag.from,active=drag.active;drag=null;
    if(active){
      const r=strip.getBoundingClientRect();
      if(event.clientY>=r.top&&event.clientY<=r.bottom&&event.clientX>=r.left&&event.clientX<=r.right)chooseDrop(event.clientX);
      else clearDrop();
      const to=dropTarget;
      suppressMacroClickUntil=performance.now()+250;
      strip.classList.remove('macro-dragging');clearDrop();
      if(strip.hasPointerCapture(event.pointerId))strip.releasePointerCapture(event.pointerId);
      if(to)moveMacroEntry(from,to.target,to.kind);
    }
  });
  const cancelDrag=()=>{drag=null;strip.classList.remove('macro-dragging');clearDrop();};
  strip.addEventListener('pointercancel',cancelDrag);
  strip.addEventListener('lostpointercapture',cancelDrag);
  strip.addEventListener('pointerleave',()=>{if(drag&&!drag.active)cancelDrag();});
  strip.scrollLeft = macroScrollLeft;
  function reveal(index,focus=false) {
    const cell = strip.children[index];
    if (!cell) return;
    const outer = strip.getBoundingClientRect(), inner = cell.getBoundingClientRect();
    if (inner.left < outer.left) strip.scrollLeft -= outer.left-inner.left+2;
    else if (inner.right > outer.right) strip.scrollLeft += inner.right-outer.right+2;
    if(focus) cell.focus({preventScroll:true});
  }
  reveal(macroIndex);
  strip.addEventListener('click', event=>{
    if(performance.now()<suppressMacroClickUntil){event.preventDefault();return;}
    const cell = event.target.closest('button[data-macro-index]');
    if (cell) selectItem(Number(cell.dataset.macroIndex));
  });
  strip.addEventListener('keydown',event=>{
    const cell = event.target.closest('button[data-macro-index]');
    if(!cell) return;
    const index = Number(cell.dataset.macroIndex);
    let next;
    if(event.key==='ArrowLeft') next=Math.max(0,index-1);
    else if(event.key==='ArrowRight') next=Math.min(project.macros.length-1,index+1);
    else if(event.key==='Home') next=0;
    else if(event.key==='End') next=project.macros.length-1;
    else return;
    event.preventDefault();event.stopPropagation();
    if(next!==index) {
      selectItem(next);
      $('macro-bank-strip').children[next]?.focus({preventScroll:true});
    }
  });
}

function renderSongControls() {
  const bar = $('song-controls');
  const oldMacros = $('macro-bank-strip');
  if(oldMacros) macroScrollLeft = oldMacros.scrollLeft;
  bar.setAttribute('aria-label','Song order editor');
  const oldStrip = $('song-order-strip');
  if(oldStrip) orderScrollLeft = oldStrip.scrollLeft;
  bar.innerHTML = `<h2 class="order-heading">Song order</h2><div class="song-mode-group" aria-label="Playback scope">
    <button id="play-song" class="button" aria-pressed="${transportSongMode()}" title="Play the song order">Song</button>
    <button id="play-pattern" class="button" aria-pressed="${!transportSongMode()}" title="Play only the selected pattern">Pattern</button>
  </div>
  <button id="song-order" class="button" title="Focus the pattern playback order">Order · ${project.songOrder.length}</button>
  <button id="song-loop" class="button" aria-pressed="${project.songLoop}" title="Loop from the end back to the chosen order occurrence">${project.songLoop ? 'Loop song' : 'Once'}</button>

  <label class="tempo-control">Tempo <input id="tempo" inputmode="numeric" type="text" value="${project.tempo}" maxlength="3" title="150 = whole steps per row; other values change sequence tempo only"></label>
  <div class="arrangement-speed" aria-label="Sequence groove">
    <span class="speed-label">Groove <small>steps/row</small></span>
    <div class="speed-buttons">
      <button id="speed-minus" class="icon" type="button" aria-label="Decrease steps per row" title="Fewer steps per row (faster)">−</button>
      <input id="speed-value" type="text" maxlength="1279" value="${projectGroove(project).join(' ')}" aria-label="Groove steps per row" title="One duration or repeating durations, separated by spaces">
      <button id="speed-plus" class="icon" type="button" aria-label="Increase steps per row" title="More steps per row (slower)">+</button>
    </div>
  </div>
  ${advancedPanel('song-advanced','Advanced · '+VOICES.length+' voices',`<label class="song-loop-control">Loop to <select id="song-loop-start" class="field-control" aria-label="Song loop start occurrence" title="After the final occurrence, jump back here; the intro plays once.">${project.songOrder.map((pattern,i)=>'<option value="'+i+'" '+(i===(project.songLoopStart??0)?'selected':'')+'>'+digits(i+1,2)+' · '+patternId(pattern)+'</option>').join('')}</select></label><label class="voice-count-control">Voices <select id="voice-count" class="field-control" aria-label="Voice count">${Array.from({length:MAX_VOICES},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===VOICES.length?'selected':'')+'>'+(i+1)+'</option>').join('')}</select></label>`)}
  <span id="song-position" class="song-position"></span>
  <div id="song-order-editor" class="song-order-editor">${orderEditorMarkup()}</div>`;
  bindAdvancedPanels(bar);
  $('play-song').addEventListener('click', () => setPlayMode('song'));
  $('play-pattern').addEventListener('click', () => setPlayMode('pattern'));
  $('song-order').addEventListener('click', () => revealOrderCell(selectedSongOrderIndex(), true));
  bindOrderEditor();
  $('voice-count').addEventListener('change',e=>changeVoiceCount(Number(e.target.value)));
  $('speed-minus').addEventListener('click', () => adjustSpeed(-1));
  $('speed-plus').addEventListener('click', () => adjustSpeed(1));
  $('speed-value').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});
  $('speed-value').addEventListener('change',e=>{
    const groove=parseGroove(e.target.value);
    if(!groove){
      e.target.value=projectGroove(project).join(' ');return note('Groove: 1–'+MAX_GROOVE_LENGTH+' entries, each 1–'+MAX_FRAMES_PER_ROW+' frames.');
    }
    setSpeed(groove);
  });
  $('song-loop').disabled = !transportSongMode();
  $('song-loop-start').disabled = !transportSongMode() || !project.songLoop;
  $('song-loop-start').addEventListener('change',e=>{
    const index=Number(e.target.value);
    if(!inRange(index,0,project.songOrder.length-1)||index===(project.songLoopStart??0))return;
    // Drop stale forecast/audio buffers while retaining the audible row.
    if(playing)runClock();
    const wasPlaying=playing, frame=currentFrame;
    resetTransport(false);
    update(()=>{project.songLoopStart=index;});
    if(frame?.row!=null&&frame.orderIndex!=null)seekToOrderRow(frame.orderIndex,frame.row,wasPlaying);
    else if(wasPlaying)resumeTransport();
    note('Song loop returns to occurrence '+digits(index+1,2)+' · '+patternId(project.songOrder[index])+'.');
  });
  $('song-loop').addEventListener('click', () => {
    // Recycle the queue safely so changing order loop policy never corrupts a live cursor.
    resetTransport(false);
    update(() => { project.songLoop = !project.songLoop; });
  });
  $('tempo').addEventListener('change', e => {
    const value=integer(e.target.value.trim());
    if (!inRange(value,MIN_TEMPO,MAX_TEMPO)) {e.target.value=project.tempo;return note('Tempo must be 32–255.');}
    if(value !== project.tempo) {update(()=>{project.tempo=value;},false);updateTransport();}
  });
  $('tempo').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});
  updateSongPosition();
}

function setPlayMode(mode) {
  if (project.playMode === mode) return;
  resetTransport(false);
  if (mode === 'song' && tab === 'sequence') compareIndex = null;
  update(() => { project.playMode = mode; });
}

function updateSongPosition() {
  const label = $('song-position');
  const frame = currentFrame;
  if (label) {
    if (!transportSongMode()) setText(label,'Selected pattern only');
    else {
      const index = selectedSongOrderIndex();
      setText(label,frame?.orderIndex != null
        ? patternId(frame.patternIndex) + ' · ' + (frame.orderIndex + 1) + '/' + project.songOrder.length
        : frame ? 'Macro tail' : index >= 0
          ? patternId(project.songOrder[index]) + ' · ' + (index + 1) + '/' + project.songOrder.length
          : 'Pattern not in order');
    }
  }
  const active = transportSongMode() && frame?.orderIndex != null ? frame.orderIndex : -1;
  if (active >= 0 && playing && followMode) {
    if (tab === 'macro') patternIndex = frame.patternIndex;
    if (frame.patternIndex === patternIndex) selectedOrderIndex = active;
  }
  const strip = $('song-order-strip');
  if (!strip) return;
  const index = selectedSongOrderIndex();
  const previous = Number(strip.dataset.active ?? -1);
  const prevSelected = Number(strip.dataset.selected ?? -1);
  if (previous !== active) {
    strip.children[previous]?.classList.remove('order-playing');
    strip.children[previous]?.removeAttribute('aria-current');
    strip.children[active]?.classList.add('order-playing');
    strip.children[active]?.setAttribute('aria-current','true');
    strip.dataset.active = active;
    if (playing && followMode) revealOrderCell(active);
  }
  if (prevSelected !== index || !strip.dataset.initialized) {
    const old = strip.children[prevSelected], cell = strip.children[index];
    old?.setAttribute('aria-pressed','false');
    if(old) old.tabIndex=-1;
    else if(strip.firstElementChild) strip.firstElementChild.tabIndex=-1;
    cell?.setAttribute('aria-pressed','true');
    if(cell) cell.tabIndex=0;
    else if(strip.firstElementChild) strip.firstElementChild.tabIndex=0;
    strip.dataset.selected = index;
    strip.dataset.initialized = 'true';
    syncOrderActions();
  }
}

function orderEditorMarkup() {
  const selectedIndex = selectedSongOrderIndex();
  const pick = project.songOrder[selectedIndex] ?? patternIndex;
  return `<div class="order-strip" id="song-order-strip" role="group" aria-label="Song order pattern occurrences">
    ${project.songOrder.map((pattern,i)=>`<button type="button" class="order-cell${project.songLoop&&i===(project.songLoopStart??0)?' order-loop-start':''}${project.songSlots?.[i]?' order-own':''}" data-order-index="${i}" draggable="true" style="--order-hue:${orderHue(pattern).toFixed(1)}${project.songOrderColors?.[i]?';--order-custom:'+project.songOrderColors[i]:''}" title="Order ${i+1} · ${patternId(pattern)} · ${escape(project.patterns[pattern].name)}${project.songLoop&&i===(project.songLoopStart??0)?' · Loop start':''}${slotHasLanes(project,i)?' · voices play other patterns':''}${slotGroove(project,i)?' · groove '+slotGroove(project,i).join(' '):''}" aria-label="Occurrence ${i+1}, ${patternId(pattern)}, ${escape(project.patterns[pattern].name)}" aria-pressed="${i===selectedIndex}" tabindex="${i===Math.max(0,selectedIndex)?0:-1}"><span>${patternId(pattern).slice(1)}</span><small>${i+1}</small></button>`).join('')}
  </div>
  <div class="order-actions" aria-label="Edit song order">
    <label class="slot-plays" id="slot-plays" for="order-pattern"></label>
    <select id="order-pattern" class="field-control" aria-label="Pattern played by the selected slot" title="Choose which pattern this slot of the song plays">
      ${project.patterns.map((p,i)=>`<option value="${i}" ${i===pick?'selected':''}>${patternId(i)} · ${escape(p.name)}</option>`).join('')}
    </select>
    <button type="button" id="order-new" class="button" title="Insert the next available blank pattern">+ New</button>
    <button type="button" id="order-duplicate" class="button" title="Repeat the selected pattern and color after it">Duplicate</button>
    <button type="button" id="order-copy" class="button" title="Copy the selected occurrence and color">Copy</button>
    <button type="button" id="order-paste" class="button" title="Replace the selected occurrence with the copied pattern and color">Paste</button>
    <div class="order-actions-right">
    <details class="order-palette" id="order-palette"><summary class="button" aria-label="Occurrence color palette"><span id="order-color-swatch" class="order-swatch"></span> Color</summary>
      <div class="order-palette-popover" role="group" aria-label="Choose occurrence color">
        ${ORDER_PALETTE.map(color=>'<button type="button" class="palette-swatch" data-color="'+color+'" style="--swatch:'+color+'" aria-label="Color '+color+'" title="'+color+'"></button>').join('')}
        <button type="button" id="order-color-auto" class="button">Auto</button><label class="order-custom-color">Custom <input type="color" id="order-color-custom" aria-label="Custom occurrence color"></label>
      </div></details>
    <button type="button" id="order-left" class="icon order-arrow" aria-label="Move occurrence left" title="Move occurrence left">‹</button>
    <button type="button" id="order-right" class="icon order-arrow" aria-label="Move occurrence right" title="Move occurrence right">›</button>
    <button type="button" id="order-remove" class="icon order-remove" aria-label="Remove occurrence" title="Remove occurrence">×</button>
${advancedPanel('order-bulk','Bulk actions',`    <button type="button" id="order-all" class="button" title="Use every pattern once, in bank order">All</button>
    <button type="button" id="order-clear" class="button" title="Clear arrangement (keeps pattern bank); click twice to confirm">Clear</button>`)}
    </div>
    ${advancedPanel('slot-voices','Per voice',slotVoicesMarkup())}
  </div>`;
}

// What the selected slot does differently: another pattern for one voice, or its own groove.
// Closed until someone wants it; the voice is the one selected in the table.
function slotVoicesMarkup() {
  return `<div class="lane-grid" id="lane-grid" role="group" aria-label="Pattern of each voice in each slot"></div>
    <div class="lane-line">
      <label class="lane-voice" id="lane-voice" for="lane-pattern"></label>
      <select id="lane-pattern" class="field-control" title="Which pattern this voice plays in this slot"></select>
      <button type="button" id="lane-new" class="button" title="Give this voice a new, empty sequence in this slot">+ New</button>
      <span class="lane-own" id="lane-own"><label>Rows <input type="number" id="lane-rows" class="field-control" min="1" max="${MAX_BANK}"></label>
        <button type="button" id="lane-loop" class="button" aria-pressed="false" title="Loop: repeat until the slot ends. Off: play once, then stay quiet">Loop</button></span>
      <span class="lane-used" id="lane-used"></span>
      <button type="button" id="lane-unique" class="button" title="Copy this voice's notes, so that editing them here changes nothing else">Make unique</button>
    </div>
    <label class="lane-groove">Slot groove <input type="text" id="slot-groove" class="field-control" list="slot-grooves" autocomplete="off" title="Steps per row while this slot plays, such as 7 5. Empty: the song's groove"></label>
    <datalist id="slot-grooves"></datalist>`;
}
function laneGridMarkup() {
  return project.songOrder.map((own,slot)=>'<div class="lane-column">'+VOICES.map((_,voice)=>{
    const lane=slotLane(project,slot,voice);
    return '<button type="button" tabindex="-1" class="lane-cell'+(lane?' own':'')+'" data-lane-slot="'+slot+'" data-lane-voice="'+voice+'" style="'+voiceStyle(voice)+'" aria-label="Slot '+(slot+1)+', Voice '+(voice+1)+': '
      +patternId(lane?.pattern??own)+(lane?(lane.loop?', looped':', once'):'')+'">'+(lane?patternId(lane.pattern).slice(1)+(lane.loop?'↻':''):'·')+'</button>';
  }).join('')+'</div>').join('');
}
function syncLaneGrid() {
  const grid=$('lane-grid');
  if(!grid||!$('slot-voices').open)return;
  grid.innerHTML=laneGridMarkup();
  grid.scrollLeft=$('song-order-strip').scrollLeft;
  syncSlotVoices();
}
function syncLaneTags() {
  const slot=viewSlot();
  sequenceTitleNodes.forEach((button,voice)=>{
    const tag=button.nextElementSibling, lane=slot<0?null:slotLane(project,slot,voice);
    if(!tag)return;
    setValue(tag,'hidden',!lane);
    if(lane){setText(tag,patternId(lane.pattern)+(lane.loop?'↻':''));tag.title='In this slot, Voice '+(voice+1)+' plays '+patternId(lane.pattern)+' · '+project.patterns[lane.pattern].name+(lane.loop?', looped':', once');}
  });
}
function syncSlotVoices() {
  const picker=$('lane-pattern');
  if(!picker||!$('slot-voices').open)return;
  const slot=selectedSongOrderIndex(), voice=selectedVoice, valid=slot>=0, own=project.songOrder[slot];
  const lane=valid?slotLane(project,slot,voice):null, plays=lane?.pattern??own;
  const grid=$('lane-grid');
  grid.querySelector('.lane-cell.selected')?.classList.remove('selected');
  if(valid)grid.children[slot]?.children[voice]?.classList.add('selected');
  setText($('lane-voice'),valid?'Slot '+digits(slot+1,2)+' · Voice '+(voice+1):'No slot');
  $('lane-voice').style.cssText=voiceStyle(voice);
  const key=JSON.stringify([own,project.patterns.map(p=>p.name)]);
  if(picker.dataset.key!==key){
    picker.dataset.key=key;
    picker.innerHTML=(valid?'<option value="">Same as slot · '+patternId(own)+'</option>':'')+project.patterns.map((p,i)=>i===own?'':'<option value="'+i+'">'+patternId(i)+' · '+escape(p.name)+'</option>').join('');
  }
  picker.value=lane?String(lane.pattern):'';
  for(const id of ['lane-pattern','lane-new','slot-groove'])$(id).disabled=!valid;
  if(project.patterns.length>=MAX_BANK)$('lane-new').disabled=true;
  $('lane-own').hidden=!lane;
  if(lane){
    if(document.activeElement!==$('lane-rows'))$('lane-rows').value=laneRows(project.patterns[lane.pattern]);
    setAttr($('lane-loop'),'aria-pressed',lane.loop);
  }
  const uses=valid?laneUses(project,plays,voice):0;
  setText($('lane-used'),uses>1?'used '+uses+'×':'');
  $('lane-unique').hidden=uses<2;
  $('lane-unique').disabled=project.patterns.length>=MAX_BANK;
  const groove=$('slot-groove');
  if(document.activeElement!==groove)groove.value=(slotGroove(project,slot)??[]).join(' ');
  groove.placeholder='song: '+projectGroove(project).join(' ');
  $('slot-grooves').innerHTML=[...new Set((project.songSlots??[]).filter(s=>s?.groove).map(s=>s.groove.join(' ')))].map(g=>'<option value="'+g+'"></option>').join('');
}
// These changes are heard while playing; the transport keeps its place where it can.
function changeSlot(change) {
  const focus=document.activeElement?.id;
  update(change);
  if(focus)$(focus)?.focus({preventScroll:true});
}
function bindSlotVoices() {
  const strip=$('song-order-strip'), grid=$('lane-grid'), panel=$('slot-voices');
  panel.addEventListener('toggle',syncLaneGrid);
  strip.addEventListener('scroll',()=>{if(panel.open)grid.scrollLeft=strip.scrollLeft;},{passive:true});
  grid.addEventListener('scroll',()=>{if(panel.open)strip.scrollLeft=grid.scrollLeft;},{passive:true});
  grid.addEventListener('click',event=>{
    const cell=event.target.closest('[data-lane-slot]');
    if(!cell)return;
    const slot=Number(cell.dataset.laneSlot);
    selectedVoice=Number(cell.dataset.laneVoice);
    if(slot!==selectedSongOrderIndex())chooseOrderOccurrence(slot);
    setVoiceHeads();updateInspect();
  });
  const slot=()=>selectedSongOrderIndex(), lane=()=>slotLane(project,slot(),selectedVoice);
  $('lane-pattern').addEventListener('change',e=>{
    const value=e.target.value, pattern=Number(value), at=slot();
    if(at<0)return;
    changeSlot(()=>setSlotLane(project,at,selectedVoice,value===''?null:{pattern,loop:lane()?.loop??true}));
  });
  $('lane-new').addEventListener('click',()=>{
    const at=slot();
    if(at<0||project.patterns.length>=MAX_BANK)return;
    changeSlot(()=>{
      const rows=Math.min(16,songPatternEnd(project.patterns[project.songOrder[at]]));
      const pattern=blankPattern('Pattern '+digits(project.patterns.length+1,2)+' · V'+(selectedVoice+1),rows,VOICES.length);
      setLaneRows(pattern,rows);project.patterns.push(pattern);
      setSlotLane(project,at,selectedVoice,{pattern:project.patterns.length-1,loop:true});
    });
  });
  $('lane-loop').addEventListener('click',()=>{const own=lane();if(own)changeSlot(()=>setSlotLane(project,slot(),selectedVoice,{...own,loop:!own.loop}));});
  $('lane-rows').addEventListener('change',e=>{
    const own=lane(), rows=Number(e.target.value);
    if(!own)return;
    if(!inRange(rows,1,MAX_BANK)){note('A sequence has 1–'+MAX_BANK+' rows.');e.target.value=laneRows(project.patterns[own.pattern]);return;}
    changeSlot(()=>setLaneRows(project.patterns[own.pattern],rows));
  });
  $('lane-unique').addEventListener('click',()=>{
    let made=null;
    changeSlot(()=>{made=makeLaneUnique(project,slot(),selectedVoice,MAX_BANK);});
    if(made!==null)note('Voice '+(selectedVoice+1)+' of slot '+digits(slot()+1,2)+' now has its own notes, '+patternId(made)+'.');
  });
  $('slot-groove').addEventListener('change',e=>{
    const text=e.target.value.trim(), groove=text?parseGroove(text):null, at=slot();
    if(at<0)return;
    if(text&&!groove){e.target.value=(slotGroove(project,at)??[]).join(' ');return note('Groove: 1–'+MAX_GROOVE_LENGTH+' entries, each 1–'+MAX_FRAMES_PER_ROW+' frames.');}
    changeSlot(()=>setSlotGroove(project,at,groove));
  });
  $('slot-voices').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();e.stopPropagation();e.target.blur();}});
  syncLaneGrid();
}
function revealOrderCell(index, focus=false) {
  const strip = $('song-order-strip'), cell = strip?.children[index];
  if(!cell) return;
  const outer = strip.getBoundingClientRect(), inner = cell.getBoundingClientRect();
  if(inner.left < outer.left) strip.scrollLeft -= outer.left-inner.left+2;
  else if(inner.right > outer.right) strip.scrollLeft += inner.right-outer.right+2;
  if(focus) cell.focus({preventScroll:true});
}

function chooseOrderOccurrence(index, focus=false) {
  if(!inRange(index,0,project.songOrder.length-1)) return;
  selectedOrderIndex = index;
  // Integrates with the transport's occurrence-aware seek. Pattern mode can
  // still edit the pattern independently of its song occurrence.
  if(transportSongMode()) seekToOrderRow(index,0,playing);
  else if(tab === 'sequence') selectItem(project.songOrder[index]);
  else {
    // Pattern selection is independent of the macro currently being edited.
    const resume = playing;
    patternIndex = project.songOrder[index];
    seekToPatternRow(0,resume);
  }
  selectedOrderIndex = index;
  updateSongPosition();
  if(project.songSlots&&tab==='sequence'){renderGrid();refreshPlot();}
  revealOrderCell(index,focus);
}

function storeOrderColors(colors){
  if(colors.some(c=>c!==null))project.songOrderColors=colors;
  else delete project.songOrderColors;
}
function disarmOrderClear(){
  const clear=$('order-clear');
  if(clear){delete clear.dataset.armed;clear.classList.remove('clear-armed');clear.textContent='Clear';}
}
function syncSlotLabels() {
  const index = selectedSongOrderIndex(), labels = slotLabels(index, project.songOrder[index], patternIndex);
  setText($('slot-plays'),labels.plays);
  if (!$('editing-label')) return;
  setText($('editing-label'),labels.editing);
  setClass($('editing-label'),'other-pattern',labels.different);
  $('editing-label').title = labels.different ? 'This pattern is not the one the selected slot plays' : '';
}
function syncOrderActions() {
  const index = selectedSongOrderIndex();
  const picker = $('order-pattern');
  if(!picker) return;
  const valid = index >= 0;
  picker.disabled=!valid;
  if(valid)picker.value=String(project.songOrder[index]);
  syncSlotLabels();
  $('order-new').disabled = project.songOrder.length >= MAX_SONG_ORDER || (project.patterns.length>=MAX_BANK&&nextEmptyPattern(project)>=MAX_BANK);
  $('order-duplicate').disabled = !valid || project.songOrder.length >= MAX_SONG_ORDER;
  $('order-copy').disabled = !valid;
  $('order-paste').disabled = !valid || !orderClipboard || orderClipboard.pattern>=project.patterns.length;
  $('order-left').disabled = !valid || index === 0;
  $('order-right').disabled = !valid || index === project.songOrder.length - 1;
  $('order-remove').disabled = !valid || project.songOrder.length <= 1;
  $('order-clear').disabled=project.patterns.length>=MAX_BANK&&nextEmptyPattern(project,true)>=MAX_BANK;
  const palette=$('order-palette'),color=valid?(project.songOrderColors?.[index]??orderColorHex(project.songOrder[index])):'#707988';
  palette.classList.toggle('disabled',!valid);palette.querySelector('summary').setAttribute('aria-disabled',String(!valid));
  $('order-color-swatch').style.background=color;
  $('order-color-custom').value=color;
  syncSlotVoices();
  if(!valid)palette.open=false;
  disarmOrderClear();
}

function applyOrderColor(color){
  const index=selectedSongOrderIndex();
  if(index<0||!orderColorValid(color)||color===(project.songOrderColors?.[index]??null))return;
  const colors=orderColors(project);colors[index]=color;
  // Color is visual metadata only: do not stop playback or alter patterns.
  rememberHistory();future=[];
  storeOrderColors(colors);writeDraft();updateButtons();
  const cell=$('song-order-strip')?.children[index];
  if(color)cell?.style.setProperty('--order-custom',color);else cell?.style.removeProperty('--order-custom');
  $('order-palette').open=false;syncOrderActions();
}

function applyOrderEdit(action, value, source=selectedSongOrderIndex()) {
  if((action==='insert'||action==='replace'||action==='paste')&&!inRange(value,0,project.patterns.length-1))return;
  const all = action === 'all' ? defaultSongOrder(project.patterns) : null;
  let newPattern=null, color=null, editAction=action, changed;
  if(action==='new'||action==='clear'){
    const index=nextEmptyPattern(project,action==='clear');
    if(index>=MAX_BANK)return note('No blank pattern is available; the pattern bank is full.');
    if(index===project.patterns.length)newPattern=blankPattern('Pattern '+digits(index+1,2),project.patterns[patternIndex].rows.length,VOICES.length);
    if(action==='clear')changed={order:[index],selection:0};
    else {editAction='insert';changed=editOrder(project.songOrder,source,'insert',index);}
  }else if(action==='paste'){
    if(!orderClipboard||source<0||orderClipboard.pattern>=project.patterns.length)return;
    color=orderClipboard.color;
    changed={order:[...project.songOrder],selection:source};
    changed.order[source]=orderClipboard.pattern;
    const slot=JSON.stringify(orderClipboard.slot);
    if(changed.order[source]===project.songOrder[source]&&color===(project.songOrderColors?.[source]??null)&&slot===JSON.stringify(songSlots(project)[source]))return;
  }else changed=all
    ? (all.length===project.songOrder.length && all.every((v,i)=>v===project.songOrder[i]) ? null : {order:all,selection:Math.min(patternIndex,all.length-1)})
    : editOrder(project.songOrder,source,action,value);
  if(!changed) return;
  const colors=editOrderColors(project,source,editAction,changed,color);
  const slots=editSongSlots(project,source,editAction,changed,orderClipboard?.slot);
  resetTransport(false);
  update(() => {
    if(newPattern)project.patterns.push(newPattern);
    project.songLoopStart = remapLoopStart(project.songLoopStart,source,editAction,changed);
    project.songOrder = changed.order;
    storeOrderColors(colors);
    storeSongSlots(project,slots);
    selectedOrderIndex = changed.selection;
    patternIndex = changed.order[changed.selection];
    if (tab === 'sequence') {
      compareIndex = null;
      selected = 0;
      chartStart = 0;
      chartOffset = 0;
      $('grid-scroll').scrollTop = 0;
    }
  });
  revealOrderCell(changed.selection,true);
  if(action==='clear')note('Arrangement cleared. Pattern bank preserved; Undo restores the order.');
}

function bindOrderEditor() {
  const strip = $('song-order-strip'), picker = $('order-pattern');
  if(!strip || !picker) return;
  strip.scrollLeft = orderScrollLeft;
  const index = selectedSongOrderIndex();
  if(!playing) revealOrderCell(index);
  picker.addEventListener('change',()=>applyOrderEdit('replace',Number(picker.value)));
  $('order-new').addEventListener('click',()=>applyOrderEdit('new'));
  $('order-duplicate').addEventListener('click',()=>applyOrderEdit('duplicate'));
  $('order-copy').addEventListener('click',()=>{
    const i=selectedSongOrderIndex();if(i<0)return;
    orderClipboard={pattern:project.songOrder[i],color:project.songOrderColors?.[i]??null,slot:songSlots(project)[i]};
    syncOrderActions();note('Copied occurrence '+digits(i+1,2)+' · '+patternId(orderClipboard.pattern)+'.');
  });
  $('order-paste').addEventListener('click',()=>applyOrderEdit('paste',orderClipboard?.pattern));
  $('order-palette').querySelector('summary').addEventListener('click',e=>{if(selectedSongOrderIndex()<0)e.preventDefault();disarmOrderClear();});
  $('order-palette').querySelectorAll('[data-color]').forEach(button=>button.addEventListener('click',()=>applyOrderColor(button.dataset.color)));
  $('order-color-auto').addEventListener('click',()=>applyOrderColor(null));
  $('order-color-custom').addEventListener('change',e=>applyOrderColor(e.target.value));
  const clear=$('order-clear');
  clear.addEventListener('click',()=>{
    if(clear.dataset.armed&&Date.now()<Number(clear.dataset.armed)){
      disarmOrderClear();applyOrderEdit('clear');return;
    }
    clear.dataset.armed=String(Date.now()+6000);clear.classList.add('clear-armed');clear.textContent='Confirm clear';
    setTimeout(()=>{if(clear.isConnected&&Date.now()>=Number(clear.dataset.armed))disarmOrderClear();},6100);
  });
  $('song-order-editor').addEventListener('pointerdown',e=>{if(!e.target.closest('#order-clear'))disarmOrderClear();});
  clear.addEventListener('keydown',e=>{if(e.key==='Escape')disarmOrderClear();});
  $('order-left').addEventListener('click',()=>applyOrderEdit('move',selectedSongOrderIndex()-1));
  $('order-right').addEventListener('click',()=>applyOrderEdit('move',selectedSongOrderIndex()+1));
  $('order-remove').addEventListener('click',()=>applyOrderEdit('remove'));
  $('order-all').addEventListener('click',()=>applyOrderEdit('all'));
  strip.addEventListener('click',event=>{
    const cell=event.target.closest('button[data-order-index]');
    if(cell) chooseOrderOccurrence(Number(cell.dataset.orderIndex),true);
  });
  strip.addEventListener('keydown',event=>{
    const cell=event.target.closest('button[data-order-index]');
    if(!cell) return;
    const i=Number(cell.dataset.orderIndex);
    let next;
    if(event.key==='ArrowLeft') next=Math.max(0,i-1);
    else if(event.key==='ArrowRight') next=Math.min(project.songOrder.length-1,i+1);
    else if(event.key==='Home') next=0;
    else if(event.key==='End') next=project.songOrder.length-1;
    else if(event.key==='Delete') {
      event.preventDefault();event.stopPropagation();applyOrderEdit('remove',undefined,i);return;
    } else return;
    event.preventDefault();event.stopPropagation();
    if(next!==i) chooseOrderOccurrence(next,true);
  });
  let dragged=null;
  strip.addEventListener('dragstart',event=>{
    const cell=event.target.closest('button[data-order-index]');
    if(!cell) return;
    dragged=Number(cell.dataset.orderIndex);
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',String(dragged));
    cell.classList.add('dragging');
  });
  strip.addEventListener('dragover',event=>{
    if(dragged===null) return;
    const cell=event.target.closest('button[data-order-index]');
    if(!cell) return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    strip.querySelector('.drop-target')?.classList.remove('drop-target');
    cell.classList.add('drop-target');
  });
  strip.addEventListener('dragleave',event=>{
    if(!strip.contains(event.relatedTarget)) strip.querySelector('.drop-target')?.classList.remove('drop-target');
  });
  strip.addEventListener('drop',event=>{
    const cell=event.target.closest('button[data-order-index]');
    if(cell && dragged!==null) {
      event.preventDefault();
      const source=dragged;
      dragged=null;
      applyOrderEdit('move',Number(cell.dataset.orderIndex),source);
    }
  });
  strip.addEventListener('dragend',()=>{
    dragged=null;
    strip.querySelector('.dragging')?.classList.remove('dragging');
    strip.querySelector('.drop-target')?.classList.remove('drop-target');
  });
  bindSlotVoices();
  syncOrderActions();
}

function boundRange(key,current=bankItems()[itemIndex()]) {
  const max=tab==='sequence'?current.rows.length:manualLimits().steps(current);
  if(key==='releaseloop')return [current.loopend,current.releaseend-1];
  if(key==='releaseend')return [current.releaseloop+1,max];
  if(key==='loopend'&&tab==='macro'&&hasRelease(current))return [current.loopstart+1,max-(current.releaseend-current.loopend)];   // the release comes along
  return key==='loopstart'?[0,current.loopend-1]:key==='loopend'?[current.loopstart+1,max]:[1,MAX_BANK];
}
function syncBoundSteppers() {
  const current=bankItems()[itemIndex()];
  setValue($('pattern-loop-bounds'),'hidden',tab==='sequence'&&!showPatternLoopControls(project.playMode,current));
  $('editor-controls').querySelectorAll('[data-bound]').forEach(button=>{
    const key=button.dataset.bound, value=key==='length'?current.rows.length:current[key];
    const [min,max]=boundRange(key,current);
    setValue(button,'disabled',!inRange(value+Number(button.dataset.delta),min,max));
  });
}
function stepBound(key,delta) {
  const input=$(key);if(!input)return;
  const current=bankItems()[itemIndex()];
  const old=key==='length'?current.rows.length:current[key];
  const value=integer(input.value.trim());
  const [min,max]=boundRange(key,current);
  const next=Math.max(min,Math.min(max,(inRange(value,min,max)?value:old)+delta));
  if(next===old){input.value=old;return;}
  input.value=String(next);
  changeBound(input);
}
function changeBound(input) {
  const key = input.id;
  const current = bankItems()[itemIndex()];
  const value = integer(input.value.trim());
  const seq = tab === 'sequence';
  const max = seq ? current.rows.length : manualLimits().steps(current);
  const old = key === 'length' ? max : current[key];
  const bounds = boundRange(key,current);
  if (!inRange(value, ...bounds)) {
    input.value = old;
    note('Enter a value from ' + bounds[0] + ' to ' + bounds[1] + '.');
    return;
  }
  if (value === old) return;
  if (seq) resetTransport(false); else stopAuditions();
  if(!seq&&(key==='loopend'||key==='releaseend')&&value>current[key])try{ensureMacroBudget(project.macros,growthValues(project.macros,current,macroEnd(current)+value-current[key]));}catch(error){input.value=old;return note(error.message);}
  update(() => {
    if (key !== 'length') {
      if (!seq && key === 'loopend' && hasRelease(current)) moveLoopEnd(current, value, project.macros); else current[key] = value;
      if (!seq) lengthenMacro(current);
      return;
    }
    const followedEnd = current.loopend === max;
    while (current.rows.length < value) current.rows.push(Array(VOICES.length).fill(null));
    current.rows.length = value;
    if (current.frames?.length > value) {current.frames.length = value; setRowFrames(current,0,current.frames[0]??null);}
    current.loopend = followedEnd ? value : Math.min(current.loopend, value);
    current.loopstart = Math.min(current.loopstart, current.loopend - 1);
  }, false);
  if ($('length')) $('length').value = current.rows.length;
  $('loopstart').value = current.loopstart;
  $('loopend').value = current.loopend;
  for(const id of ['releaseloop','releaseend'])if($(id))$(id).value=current[id];
  syncBoundSteppers();
  renderGrid();
  renderEditorFooter();
}

function renderEditorFooter() {
  const current = bankItems()[itemIndex()];
  $('editor-footer').innerHTML = tab === 'sequence'
    ? `<span>${current.rows.length} rows <span class="footer-dot">·</span> Empty note continues · pitch-only changes base</span>
      <span class="row-zoom"><button id="row-zoom-out" class="icon" type="button" aria-label="Zoom out rows" title="Zoom out (Ctrl + scroll wheel)">−</button><input id="row-zoom" type="range" min="0" max="${ZOOMS.length-1}" step="1" aria-label="Row zoom" title="Row height (Ctrl + scroll wheel)"><button id="row-zoom-in" class="icon" type="button" aria-label="Zoom in rows" title="Zoom in (Ctrl + scroll wheel)">+</button><button id="row-zoom-value" type="button" title="Back to 100%"></button></span>`
    : `<span>${current.loopend.toLocaleString('en')} step${current.loopend===1?'':'s'}${hasRelease(current)?' + '+(current.releaseend-current.loopend).toLocaleString('en')+' release':''} <span class="footer-dot">·</span> ${Number((engineHz(project)*macroRate(current)).toFixed(5))} steps/s <span class="footer-dot">·</span> Duty 0 mutes</span><button id="piano-audition" class="button" title="Focus polyphonic keyboard audition">Piano keys</button><div class="base-preview"><label>Preview base<input id="preview-base" type="text" value="${pitchLabel(base)}" aria-label="Preview base pitch"></label></div>`;
  if (tab === 'sequence') {
    $('row-zoom').addEventListener('input',event=>setRowZoom(Number(event.target.value)));
    $('row-zoom-out').addEventListener('click',()=>setRowZoom(ZOOMS.indexOf(rowZoom)-1));
    $('row-zoom-in').addEventListener('click',()=>setRowZoom(ZOOMS.indexOf(rowZoom)+1));
    $('row-zoom-value').addEventListener('click',()=>setRowZoom(ZOOMS.indexOf(1)));
    syncRowView();
  }
  if (tab === 'macro') {
    $('piano-audition').addEventListener('click', () => note('Hold several piano keys to audition the selected macro without interrupting the song. Shift changes octave.'));
    const baseInput = $('preview-base');
    baseInput.addEventListener('change', () => {
      const value = parsePitch(baseInput.value.trim());
      if (value === null) note('Enter a pitch byte (0–255) or a note such as C4+1.');
      else if (value !== base) {
        base = value;
        stopAuditions();
        refreshPlot();
      }
      baseInput.value = pitchLabel(base);
    });
    baseInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') baseInput.blur();
    });
  }
  const mode=document.createElement('span');mode.id='editor-mode-hint';mode.className='editor-mode-hint';$('editor-footer').prepend(mode);
  updateEditorModeHint();
  updateInspect();
}

function updateEditorModeHint(){
  const enabled=tab==='macro'?macroEdit:noteEdit;
  const info=editorModeInfo(tab,enabled,matchMedia('(pointer: coarse)').matches),hint=$('editor-mode-hint');
  $('grid-scroll').classList.toggle('editor-edit-active',enabled);
  if(hint){hint.textContent=info.label+' · '+info.hint;hint.dataset.mode=enabled?'edit':'browse';}
}

function updateNoteEditButton() {
  const button = $('note-edit');
  button.hidden = false;
  const follow=$('follow-mode');follow.hidden=tab!=='sequence';setAttr(follow,'aria-pressed',followMode);
  const enabled=tab==='macro'?macroEdit:noteEdit;
  updateEditorModeHint();
  button.setAttribute('aria-pressed', String(enabled));
  button.textContent = 'Edit mode: ' + (enabled ? 'On' : 'Off');
  button.title=tab==='macro'?'Toggle macro editing (Space)':'Toggle tracker-style piano keyboard entry';
  const hints=$('keyboard-hints');
  if(hints)hints.innerHTML=tab==='macro'?'<kbd>Space</kbd> Edit mode <kbd>←</kbd><kbd>→</kbd> '+(macroEdit?'Components':'Macros')+' <kbd>↑</kbd><kbd>↓</kbd> Move steps':(noteEdit?'<kbd>Piano</kbd> Enter notes <kbd>↑</kbd><kbd>↓</kbd> Move rows <kbd>←</kbd><kbd>→</kbd> Cells':'<kbd>Space</kbd> Play / pause <kbd>Shift+Space</kbd> From cursor <kbd>↑</kbd><kbd>↓</kbd> Move rows');
  $('tracker').classList.toggle('macro-editing',tab==='macro'&&macroEdit);
  if(tab==='macro')$('tracker').querySelectorAll('input.cell-input').forEach(input=>input.readOnly=!macroEdit);
  $('tracker').classList.toggle('note-editing', noteEdit && tab === 'sequence');
}

function focusPitch(row, voice) {
  focusSequenceCell(row, voice, 'base');
}

// Columns that the selected macro leaves to the one before are dim.
const showKept=()=>{const keeps=tab==='macro'&&currentMacro()?.keeps;if(keeps)setAttr($('tracker'),'data-keeps',keeps.join(' '));else $('tracker').removeAttribute('data-keeps');};
function renderNoteOptions() {
  const target = $('note-options');
  const selectedMacro = project.macros[macroIndex];
  const options = project.macros.map((macro,i) =>
    '<option value="' + i + '">' + macroId(i) + ' · ' + escape(macro.name) + '</option>').join('');
  const releaseOptions = project.macros.map((macro,i) => i === macroIndex ? '' :
    '<option value="' + i + '">' + macroId(i) + ' · ' + escape(macro.name) + '</option>').join('');
  target.innerHTML = `
    <div class="note-selects">
    ${tab === 'sequence' ? '<div class="macro-pick"><label>Macro <select id="entry-macro" class="field-control" aria-label="Selected macro">' + options + '</select></label><button id="inspect-macro" class="button" title="Edit the macro under the sequence cursor">Edit macro</button></div>' : ''}
    <label>Release <select id="release-macro" class="field-control" aria-label="Release macro" ${hasRelease(selectedMacro)?'disabled title="This macro has a release of its own, behind its loop"':''}><option value="">${hasRelease(selectedMacro)?'Inside this macro':'None / mute'}</option>${hasRelease(selectedMacro)?'':releaseOptions}</select></label>
    ${tab === 'macro' ? '<label>Preview voice <select id="preview-voice" class="field-control" aria-label="Preview voice">' + VOICES.map((_,i)=>'<option value="'+i+'">Voice '+(i+1)+'</option>').join('') + '</select></label>' : ''}
    </div><div class="note-actions">
    <button id="new-release" class="button" title="${hasRelease(selectedMacro)?'Remove the release steps behind the loop':'Add release steps behind the loop: they play when the key goes up'}">${hasRelease(selectedMacro)?'− Release':'+ Release'}</button>
    ${tab==='sequence'?'<button id="key-off" class="button" title="Let the key go here: the macro plays its release (key \\)">=== Off</button><button id="key-cut" class="button" title="Silence this voice here (key -)">--- Cut</button>':''}
    ${tab==='macro'?'<button id="macro-components" class="button" title="Link pitch, duty, volume or noise arrays to other macros">Components'+(Object.keys(COMPONENT_NAMES).filter(k=>componentUsers(project.macros,macroIndex,k).length>1).length?' · '+Object.keys(COMPONENT_NAMES).filter(k=>componentUsers(project.macros,macroIndex,k).length>1).length+' linked':'')+'</button>':''}
    ${tab === 'sequence' ? '<button id="macro-keys" class="button" title="Configure macro key assignments">Keys</button>' : ''}
    ${tab === 'sequence' ? '<button id="auto-macro" class="button" aria-pressed="' + project.autoMacro + '">Auto Macro</button>' : ''}
    </div>
    `;
  if(tab==='macro'){
    const owns=document.createElement('div');owns.className='takes-strip';owns.setAttribute('role','group');owns.setAttribute('aria-label','What this macro takes over');
    owns.title='Lit: a trigger of this macro takes it over. Dark: it goes on as the macro before had it, with its loop and its release.';
    owns.innerHTML='<strong>Takes over</strong>'+Object.keys(ELEMENTS).map(name=>'<button type="button" data-element="'+name+'" aria-pressed="'+!selectedMacro.keeps?.includes(name)+'">'+name[0].toUpperCase()+name.slice(1)+'</button>').join('');
    owns.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
      const name=button.dataset.element,keeps=Object.keys(ELEMENTS).filter(other=>(other===name)!==Boolean(selectedMacro.keeps?.includes(other)));
      if(keeps.length===Object.keys(ELEMENTS).length)return note('A macro takes over at least one thing.');
      stopAuditions();
      update(()=>{if(keeps.length)selectedMacro.keeps=keeps;else delete selectedMacro.keeps;},false);
      renderNoteOptions();showKept();
      $('note-options').querySelector('[data-element="'+name+'"]')?.focus({preventScroll:true});
      note(macroId(macroIndex)+(keeps.includes(name)?' leaves the '+name+' to the macro before it.':' takes over the '+name+'.'));
    }));
    target.append(owns);
    const shared=sharedComponentInfo(project.macros,macroIndex);
    const strip=document.createElement('div');strip.className='component-usage-strip';
    strip.setAttribute('aria-label','Shared component usage');
    if(shared.length){
      strip.innerHTML='<strong>Shared arrays</strong>'+shared.map(info=>'<button type="button" class="component-usage" title="'+escape(info.users.map(macroId).join(', '))+'">'+escape(info.label)+' · Used by '+info.count+' macros</button>').join('');
      strip.querySelectorAll('button').forEach(button=>button.addEventListener('click',macroComponentsDialog));
    }else strip.innerHTML='<span>Components are unique to this macro.</span>';
    target.append(strip);
  }
  if ($('entry-macro')) {
    $('inspect-macro').addEventListener('click', () => {
      const trigger = cellAt(selected, selectedVoice);
      if (trigger?.macro == null) return;
      macroIndex = trigger.macro;
      if(trigger.base != null)base = trigger.base;
      setTab('macro');
    });
    updateInspect();
    $('entry-macro').value = String(macroIndex);
    $('entry-macro').addEventListener('change', e => {
      stopAuditions();
      macroIndex = Number(e.target.value);
      renderNoteOptions();
      if (noteEdit) focusPitch(selected, selectedVoice);
    });
  }
  $('release-macro').value = selectedMacro.releaseMacro == null || hasRelease(selectedMacro) ? '' : String(selectedMacro.releaseMacro);
  $('release-macro').addEventListener('change', e => {
    const choice = e.target.value === '' ? null : Number(e.target.value);
    stopAuditions();
    update(() => {selectedMacro.releaseMacro = choice;}, false);
    renderNoteOptions();
    if (noteEdit && tab === 'sequence') focusPitch(selected, selectedVoice);
  });
  $('new-release').addEventListener('click', () => {
    const own=hasRelease(selectedMacro), room=manualLimits().steps(selectedMacro)-selectedMacro.loopend;
    // A quarter of a second, whatever the clock is.
    const steps=Math.min(room,Math.max(8,Math.min(128,Math.round(engineHz(project)*macroRate(selectedMacro)/4))));
    if(!own&&steps<1)return note('There is no room behind the loop. Move the loop end, or enable Advanced → Expert limits.');
    if(!own)try{ensureMacroBudget(project.macros,growthValues(project.macros,selectedMacro,selectedMacro.loopend+steps)+8*256);}catch(error){return note(error.message);}
    stopAuditions();
    update(() => {if(own)removeRelease(selectedMacro);else addRelease(selectedMacro,steps,project.macros);}, false);
    selected=tab==='macro'?Math.min(selected,rowCount()-1):selected;
    if (tab === 'macro') render(); else renderNoteOptions();
    if (noteEdit && tab === 'sequence') focusPitch(selected, selectedVoice);
    note(own?macroId(macroIndex)+' has no release any more.':'Steps '+stepNumber(selectedMacro.loopend)+' to '+stepNumber(selectedMacro.releaseend-1)+' play when the key goes up, and fade to silence.');
  });
  for(const [id,key] of [['key-off','off'],['key-cut','cut']])$(id)?.addEventListener('click',()=>{
    if(!noteEdit)return note('Turn on Edit mode to enter '+KEYS[key]+'.');
    enterKey(selected,selectedVoice,key);
  });
  $('auto-macro')?.addEventListener('click', () => {
    update(() => {project.autoMacro = !project.autoMacro;}, false);
    renderNoteOptions();
    if (noteEdit) focusPitch(selected, selectedVoice);
  });
  if ($('preview-voice')) {
    $('preview-voice').value = String(selectedVoice);
    $('preview-voice').addEventListener('change', e => {
      stopAuditions(); selectedVoice = Number(e.target.value); setVoiceHeads(); refreshPlot();
    });
  }
  $('macro-keys')?.addEventListener('click', macroKeysDialog);
  $('macro-components')?.addEventListener('click',macroComponentsDialog);
  updateAuditionStatus();
}

function macroComponentsDialog(){
  const id=macroIndex,macros=project.macros;
  const rows=Object.entries(COMPONENT_NAMES).map(([kind,label])=>{
    const users=componentUsers(macros,id,kind),shared=users.length>1;
    const options=macros.map((m,i)=>users.includes(i)?'':'<option value="'+i+'">'+macroId(i)+' · '+escape(m.name)+'</option>').join('');
    return '<div class="component-row"><div><strong>'+label+'</strong><small>'+ (shared?'Used by '+users.length+' macros · '+users.map(macroId).join(', '):'Used by 1 macro · '+macroId(id))+'</small></div><select aria-label="'+label+' component" data-component="'+kind+'"><option value="">Keep current array</option>'+(shared?'<option value="unique">Make unique (copy)</option>':'')+options+'</select></div>';
  }).join('');
  openDialog('Macro components · '+macroId(id),'<p>Link an array to another macro. Edits affect every macro sharing that array. Pitch bytes and ABS/REL are linked together; loop, rate, and release remain independent.</p><div class="component-rows">'+rows+'</div><div class="dialog-actions"><button class="button" id="unique-all-components">Make all unique</button><button class="button play" id="apply-components">Apply</button></div>');
  const apply=all=>{
    const edits=[...$('dialog-content').querySelectorAll('[data-component]')].map(el=>[el.dataset.component,all?'unique':el.value]).filter(([kind,value])=>value!==''&&(value!=='unique'||componentUsers(macros,id,kind).length>1));
    if(!edits.length){$('dialog').close();return;}
    $('dialog').close();stopAuditions();
    update(()=>{for(const [kind,value] of edits){if(value==='unique')makeComponentUnique(project.macros,id,kind);else linkComponent(project.macros,id,Number(value),kind);}});
    note('Macro component references updated. Undo is available.');
  };
  $('apply-components').onclick=()=>apply(false);
  $('unique-all-components').onclick=()=>apply(true);
}

function macroKeysDialog() {
  const labels = '1234567890';
  openDialog('Macro key assignments', '<p>Use 1–0 in a Macro cell to select the mapped macro; in Edit mode, it also enters it. Alt+1–0 selects macros from pitch cells without stealing piano notes.</p><div class="key-mappings">' +
    [...labels].map((key,slot) => {
      const current = project.macroKeys[slot];
      const choices = project.macros.map((m,i)=>'<option value="'+i+'" '+(current===i?'selected':'')+'>'+macroId(i)+' · '+escape(m.name)+'</option>').join('');
      const pending = current != null && current >= project.macros.length ? '<option selected value="'+current+'">'+macroId(current)+' (not created)</option>' : '';
      return '<label><kbd>'+key+'</kbd><select class="field-control macro-key-map" aria-label="Macro shortcut '+key+'" data-slot="'+slot+'"><option value="" '+(current==null?'selected':'')+'>Unassigned</option>'+pending+choices+'</select></label>';
    }).join('') + '</div><div class="dialog-actions"><button class="button" id="key-defaults">Reset defaults</button><button class="button play" id="key-apply">Apply</button></div>');
  $('key-defaults').onclick=()=>{document.querySelectorAll('.macro-key-map').forEach((el,i)=>{
    if (![...el.options].some(o=>o.value===String(i))) el.add(new Option(macroId(i)+' (not created)',String(i)));
    el.value=String(i);
  });};
  $('key-apply').onclick=()=>{
    const keys=[...document.querySelectorAll('.macro-key-map')].map(el=>el.value===''?null:Number(el.value));
    update(()=>{project.macroKeys=keys;},false); $('dialog').close(); focusPitch(selected,selectedVoice);
  };
}

function focusSequenceCell(row, voice, field='base') {
  if(compactView)field='base';
  if(!inRange(row,0,activeGridCount()-1))return;
  row=mergeTop(row,voice);
  selectRow(row,voice,true);
  const input=playingRow(row)?.querySelector('[data-field="'+field+'"][data-voice="'+voice+'"]');
  if(input){
    input.focus({preventScroll:true});
    const grid=$('grid-scroll'),cell=input.getBoundingClientRect(),r=grid.getBoundingClientRect();
    if(cell.left<r.left)grid.scrollLeft-=r.left-cell.left;
    else if(cell.right>r.right)grid.scrollLeft+=cell.right-r.right;
  }
}
function selectMacroByKey(slot, target, write) {
  const index=project.macroKeys[slot];
  if (index == null || index >= project.macros.length) {note('No macro assigned to that key yet. Use Keys to configure it.');return;}
  stopAuditions(); macroIndex=index; renderNoteOptions();
  if (write) {
    const row=Number(target.dataset.row), voice=Number(target.dataset.voice);
    const existing=cellAt(row,voice);
    const next=editSequenceCell(existing,'macro',index);
    if (existing?.macro !== index) editCell(row,voice,next);
    syncRow(row,voice); for (const cell of playingRow(row).querySelectorAll('[data-voice="'+voice+'"]')) cell.defaultValue=cell.value;
    focusSequenceCell(Math.min(row+1,rowCount()-1),voice,'macro');
  }
}

function focusMacroCell(row,field=macroField){
  macroField=macroCursorFields().includes(field)?field:'pitch';
  selectRow(row,undefined,true);
  const cell=playingRow(row)?.querySelector('[data-field="'+macroField+'"]');
  cell?.focus({preventScroll:true});
  if(cell?.tagName==='INPUT'&&macroEdit)cell.select();
}
function toggleMacroEdit(){
  if(tab!=='macro')return;
  const focused=document.activeElement;
  if(macroEdit&&focused?.matches('#tracker .cell-input'))commitCell(focused);
  if(focused?.matches('#tracker [data-field]'))macroField=focused.dataset.field;
  macroEdit=!macroEdit;
  updateNoteEditButton();
  if(macroEdit)focusMacroCell(selected,macroField);
  else $('piano-audition')?.focus({preventScroll:true});
}
function toggleNoteEdit() {
  if (tab === 'macro') {toggleMacroEdit();return;}
  if (tab !== 'sequence') return;
  noteEdit = !noteEdit;
  updateNoteEditButton();
  if (!noteEdit) stopAuditions();
  if (noteEdit) {
    focusPitch(selected, selectedVoice);
    note('Edit mode: hold piano keys to audition the selected macro; letting go plays its release.');
  }
}

function enterPianoNote(row, voice, pitch) {
  // High shifted preview keys may exceed the stored unsigned base byte.
  // Audition them at their true pitch, but never wrap or corrupt a project.
  if(pitch!==null&&!inRange(pitch,0,255))return note(pitchLabel(pitch)+' is preview-only: sequence base pitch must fit 0–255.');
  row = mergeTop(row, voice);
  const old = cellAt(row, voice);
  const next = pitch === null ? editSequenceCell(old,'base',null) : noteCell(old, pitch, macroIndex, project.autoMacro);
  if (old?.base !== next?.base || old?.macro !== next?.macro || old?.key !== next?.key) {
    editCell(row, voice, next);
  }
  syncRow(row, voice);
  for (const cell of playingRow(row).querySelectorAll('[data-voice="' + voice + '"]')) {
    if (cell.matches('.cell-input')) cell.defaultValue = cell.value;
  }
  updateInspect();
  focusPitch(pitch === null ? row : cellStep(row, voice, 1), voice);
}

// === lets the key go, --- cuts.
function enterKey(row, voice, key) {
  row = mergeTop(row, voice);
  const old = cellAt(row, voice), next = editSequenceCell(old, 'base', key);
  if (old?.key !== key) editCell(row, voice, next);
  syncRow(row, voice);
  for (const cell of playingRow(row)?.querySelectorAll('[data-voice="' + voice + '"]') ?? []) if (cell.matches('.cell-input')) cell.defaultValue = cell.value;
  updateInspect();
  focusSequenceCell(cellStep(row, voice, 1), voice, 'base');
}
function updateInspect() {
  const button = $('inspect-macro');
  if (!button) return;
  const trigger = cellAt(selected, selectedVoice);
  setValue(button,'disabled',trigger?.macro == null);
  setText(button,trigger?.macro != null ? 'Edit ' + macroId(trigger.macro) : 'Edit macro');
}

function voiceStyle(voice) {
  return '--voice:'+colors[voice];
}

// Sequence cells never accept native text entry: the grid's keydown and paste
// handlers do all the editing. A real <input> brings its own shadow tree and
// layout boxes, so 48 per row made every scroll step costly. The table cell
// itself is focusable instead, with the same value/defaultValue surface.
// Macro cells, which do accept typing, remain real inputs.
const SEQUENCE_PLACEHOLDER={base:'···',macro:'··',volume:'·'};
const sequenceCellProperties={
  value:{
    get(){return this.cellValue;},
    set(next){
      next=String(next);
      if(next===this.cellValue)return;
      if(!next!==!this.cellValue)this.classList.toggle('empty',!next);
      this.cellValue=next;
      (this.firstChild.nodeType===3?this.firstChild:this.firstChild.firstChild).data=next||SEQUENCE_PLACEHOLDER[this.dataset.field];
    }
  }
};
// One rule per voice keeps the cells free of inline styles. The custom
// property is only needed by the single focused cell.
document.head.append(Object.assign(document.createElement('style'),{textContent:colors.map((color,voice)=>{
  const cell='#tracker-rows td.cell-input[data-voice="'+voice+'"]';
  return cell+'{color:'+color+'}'
    +cell+'[data-field=macro]{color:color-mix(in srgb,'+color+' 63%,#c2c9d6)}'
    +cell+'[data-field=volume]{color:color-mix(in srgb,'+color+' 65%,#a7afbd)}'
    +cell+':focus{--voice:'+color+'}';
}).join('')}));
// Column widths are shared the same way; rewritten only when they change.
const gridColumnRule=document.head.appendChild(document.createElement('style'));
function sequenceCell(field,voice){
  return '<td class="cell-input empty'+(field===(compactView?'base':'volume')?' voice-end':'')+'" role="gridcell" aria-readonly="true" tabindex="-1" data-row="0" data-field="'+field+'" data-voice="'+voice+'">'+SEQUENCE_PLACEHOLDER[field]+'</td>';
}

function inputCell(row, field, value, voice = 0) {
  const seq = tab === 'sequence';
  const label = (seq ? 'Voice ' + (voice + 1) + ', ' : '') + field + (seq ? ', row ' : ', step ') + row;
  const pitch = field === 'base' || field === 'pitch';
  const help = '';
  const placeholder = field === 'base' ? '···' : seq && field === 'volume' ? '·' : '··';
  return `<input class="cell-input" data-row="${row}" data-field="${field}" data-voice="${voice}" ${seq ? 'readonly inputmode="none"' : ''} ${seq || pitch ? '' : 'inputmode="numeric"'}
    aria-label="${label}" ${help} autocomplete="off" spellcheck="false" maxlength="8" placeholder="${placeholder}" value="${value}">`;
}

function makeGridRow() {
  const seq = tab === 'sequence';
  const node = document.createElement('tr');
  node.dataset.poolSlot=String(++gridPoolSerial);
  const grip=seq?'<i class="row-grip" title="Drag to change how long this row lasts. Double-click: follow the groove"></i>':'';
  let body = (seq&&framesShown?'<td class="frames-cell" role="gridcell" tabindex="-1" data-row="0"><span></span>'+grip+'</td>':'')
    +'<th scope="row"><button class="row-select" data-row="0">000</button>'+grip+'</th>';
  if(seq) {
    for(let voice=0;voice<VOICES.length;voice++){
      for(const field of visibleSeqFields())body+=sequenceCell(field,voice);
    }
  } else {
    const full=fullMacro(), cell=field=>'<td>'+(full?'<div class="column-cell"><button type="button" class="mode column-mode" tabindex="-1" data-row="0" data-column="'+field+'"></button>'+inputCell(0,field,0)+'</div>':inputCell(0,field,0))+'</td>';
    const noiseCell='<td><div class="noise-cell'+(full?' with-mode':'')+'">'+(full?'<button type="button" class="mode column-mode" tabindex="-1" data-row="0" data-column="noise"></button>':'')
      +'<button type="button" class="noise-switch" tabindex="-1" data-row="0" data-noise-switch></button>'+inputCell(0,'noise','')+'</div></td>';
    body += '<td><button class="mode" data-row="0" data-field="mode">ABS</button></td>'
      + '<td>'+inputCell(0,'pitch',0)+'</td>'
      + (full?cell('duty'):'<td><div class="macro-duty">'+inputCell(0,'duty',0)+'<span class="duty-meter"><i></i></span></div></td>')
      + cell('volume')+noiseCell+(full?cell('pan')+cell('phase')+cell('fine'):'');
  }
  node.innerHTML=body;
  if(seq)for(const cell of node.querySelectorAll('.cell-input')){
    cell.cellValue=cell.defaultValue='';
    Object.defineProperties(cell,sequenceCellProperties);
  }
  gridRowParts.set(node,{
    step:node.querySelector('.row-select'),
    frames:node.querySelector('.frames-cell'),
    inputs:[...node.querySelectorAll('.cell-input')],
    mode:node.querySelector('.mode'),
    modes:[...node.querySelectorAll('.column-mode')],
    noiseSwitch:node.querySelector('.noise-switch'),
    duty:node.querySelector('.duty-meter i')
  });
  return node;
}

const COLUMN_HELP={
  duty:['0–255','signed change of the duty before this macro was triggered; +0 stays'],
  volume:['0–255','part of the volume before this macro was triggered; 255 stays, 0 is silent'],
  noise:['0 = 16 Hz, the lowest; 254 = 32 kHz','signed change of the noise before this macro was triggered; +0 stays, and no noise stays no noise'],
  pan:['−127 = left, 0 = center, +127 = right','signed change of the pan before this macro was triggered; +0 stays'],
  phase:['sets the wave to this point; 256 is one whole wave','turns the wave by this much; +0 does nothing'],
  fine:['fine pitch, −128 to +127: 256 make one pitch step','added to the fine pitch before this macro was triggered; +0 stays']
};
// Noise that is switched off shows no value. Typing one switches it on, clearing it switches it off.
const columnText=(macro,field,row)=>field==='noise'&&!noiseSwitch(macro,row)?'':showColumn(macro,field,row);
const NO_NOISE=/^(?:off|-+|–|[·.]+)?$/i;
function syncColumnModes(node,macro,row){
  const {inputs,modes,duty,noiseSwitch:button}=gridRowParts.get(node);
  if(button){
    const on=noiseSwitch(macro,row);
    setText(button,on?'ON':'OFF');setAttr(button,'aria-pressed',on);
    setAttr(button,'aria-label','Noise '+(on?'on':'off')+', step '+row);
  }
  for(const input of inputs)if(input.dataset.field!=='pitch'){
    const field=input.dataset.field,relative=columnRelative(macro,field,row),value=columnValue(macro,field,row);
    setAttr(input,'title',field==='noise'&&!noiseSwitch(macro,row)?'Noise is off: PWM only':field==='noise'&&!relative?noiseFrequency(value+1).toFixed(1)+' Hz LFSR clock':(relative?'REL: ':modes.length?'ABS: ':'')+COLUMN_HELP[field][Number(relative)]);
  }
  for(const button of modes){
    const relative=columnRelative(macro,button.dataset.column,row);
    setText(button,relative?'REL':'ABS');setAttr(button,'data-relative',relative);
    setAttr(button,'aria-label','Toggle '+button.dataset.column+' mode, step '+row);
  }
  if(duty)setStyle(duty,'--duty',macro.duties[row]/2.55+'%');
}
function toggleColumnMode(field,row){
  if(!macroEdit)return note('Turn on Edit mode to change ABS and REL.');
  update(()=>writeColumnMode(columnMacros(field),field,[row],!columnRelative(currentMacro(),field,row)),false);
  syncRow(row,0);
  for(const cell of playingRow(row)?.querySelectorAll('input')||[])cell.defaultValue=cell.value;
  focusMacroCell(row,field);
}
function toggleNoise(row){
  if(!macroEdit)return note('Turn on Edit mode to switch noise.');
  update(()=>writeNoiseSwitch(columnMacros('noise'),[row],!noiseSwitch(currentMacro(),row)),false);
  syncRow(row,0);
  for(const cell of playingRow(row)?.querySelectorAll('input')||[])cell.defaultValue=cell.value;
  focusMacroCell(row,'noise');
}
function toggleWholeNoise(){
  if(!macroEdit)return note('Turn on Edit mode to switch noise.');
  const macro=currentMacro(),steps=Array.from({length:macroEnd(macro)},(_,i)=>i),on=!steps.every(i=>noiseSwitch(macro,i));
  update(()=>writeNoiseSwitch(columnMacros('noise'),steps,on),false);
  renderGrid();
  note('Noise is '+(on?'on':'off')+' in all steps now.');
}
function toggleWholeColumn(field){
  if(!macroEdit)return note('Turn on Edit mode to change ABS and REL.');
  const macro=currentMacro(),steps=Array.from({length:macroRows(macro)},(_,i)=>i);
  const relative=steps.slice(0,macroEnd(macro)).some(i=>!columnRelative(macro,field,i));
  update(()=>writeColumnMode(columnMacros(field),field,steps,relative),false);
  renderGrid();
  note('All steps of '+field+' are '+(relative?'REL':'ABS')+' now.');
}
function gridSpanCount(){return gridSongWindow?gridSongWindow.end-gridSongWindow.start:rowCount();}
function gridSpanStart(){return gridSongWindow?.start??0;}
function activeGridKey(row){return row==null?null:(gridSongWindow?.activeBase??0)+row;}
function activeGridIndex(row){return activeGridKey(row)-gridSpanStart();}
function activeGridCount(){return gridSongWindow?gridSongWindow.activeEnd-gridSongWindow.activeBase:rowCount();}
function refreshGridContext(active){
  const next=active&&songMode()?songWindow(project,currentFrame):null;
  const changed=next?.key!==gridSongWindow?.key;
  gridSongWindow=next;
  if(changed){gridRange=null;markerGeometry=null;syncLaneTags();}
  return changed;
}
function gridDescriptor(key){
  return gridSongWindow?songWindowRow(gridSongWindow,key):{entry:gridEntry,row:key,active:true,orderIndex:null,patternIndex:itemIndex(),start:0};
}
function bindGridRow(node,key,force=false) {
  const {step,inputs,mode,duty}=gridRowParts.get(node);
  const descriptor=gridDescriptor(key);
  if(!descriptor)return;
  const {entry,row,active,orderIndex,patternIndex,start}=descriptor,seq=tab==='sequence';
  const parts=gridRowParts.get(node), identity=[key,row,orderIndex,patternIndex,active].join('/');
  const changed=parts.identity!==identity||parts.entry!==entry;
  setAttr(node,'aria-rowindex',key-gridSpanStart()+3);
  if(!changed&&!force)return;
  parts.identity=identity;parts.entry=entry;
  const looping=!seq||entry.loop;
  const rowKey=String(row);
  setAttr(node,'data-absolute-row',key);
  if(active)setAttr(node,'data-row',rowKey);else node.removeAttribute('data-row');
  setAttr(node,'data-context-row',rowKey);
  if(orderIndex!=null)setAttr(node,'data-order-index',orderIndex);else node.removeAttribute('data-order-index');
  const boundary=gridSongWindow&&row===0;
  const label=boundary?patternId(patternIndex):stepNumber(row);
  setText(step,label);setAttr(step,'aria-label',(active?(seq?'Move the player to row ':'Inspect step '):'Neighbor '+patternId(patternIndex)+' row ')+row);
  setValue(step,'disabled',!active);setValue(step,'tabIndex',active?0:-1);
  if(active)setAttr(step,'data-row',rowKey);else step.removeAttribute('data-row');
  for(const input of inputs){
    if(active)setAttr(input,'data-row',rowKey);else input.removeAttribute('data-row');
    setValue(input,'disabled',!active);setValue(input,'tabIndex',active?0:-1);
    if(!seq)setValue(input,'readOnly',!macroEdit);
    const {field,voice}=input.dataset;
    setAttr(input,'aria-label',(active?'':'Neighbor '+patternId(patternIndex)+' · ')+(seq?'Voice '+(Number(voice)+1)+', ':'')+field+(seq?', row ':', step ')+row);
  }
  for(const button of parts.modes)setAttr(button,'data-row',rowKey);
  if(parts.noiseSwitch)setAttr(parts.noiseSwitch,'data-row',rowKey);
  if(mode){setAttr(mode,'data-row',rowKey);setAttr(mode,'aria-label','Toggle pitch mode, step '+row);}
  const cls=(row%4===0?'stripe ':'')+(active&&row===selected?'selected ':'')+(active&&row===lastPlayingRow?'playing ':'')
    +(looping&&row===entry.loopstart?'loop-start ':'')+(looping&&row===entry.loopend-1?'loop-last ':'')
    +(!seq&&hasRelease(entry)&&row>=entry.loopend?'release-row ':'')+(!seq&&row===entry.releaseloop?'release-loop ':'')+(!seq&&hasRelease(entry)&&row===entry.releaseend-1?'release-last ':'')
    +(active?'':'neighbor-row ')+(boundary?'occurrence-boundary':'')+(scaledRows()?heightClass(tableScale().height(key)):'');
  setValue(node,'className',cls.trim());
  const slot=!seq?-1:orderIndex??viewSlot();
  if(parts.frames)bindFrames(parts.frames,entry,row,slot,active);
  if(seq)bindBlocks(parts,patternIndex,row,slot,active,key,descriptor.end??entry.rows.length);
  const lanes=slot>=0&&slotHasLanes(project,slot)?project.songSlots[slot].lanes:null;
  // A prefetched row already has its correct values; promotion updates only
  // editability/selection, not the twelve cells of the neighboring sequence.
  if(!force&&parts.boundEntry===entry&&parts.boundRow===row&&parts.boundLanes===lanes)return;
  const marked=lanes||parts.boundLanes;
  parts.boundEntry=entry;parts.boundRow=row;parts.boundLanes=lanes;
  function assign(input,value){
    value=String(value);
    setValue(input,'defaultValue',value);
    setValue(input,'value',value);
  }
  if(seq){
    for(let voice=0;voice<VOICES.length;voice++){
      const stride=seqStride(),at=lanes?slotCell(project,slot,row,voice):null,col=voice*stride;
      const trigger=!at?entry.rows[row][voice]:at.silent?null:project.patterns[at.pattern].rows[at.row][voice];
      if(marked)for(let i=col;i<col+stride;i++){setClass(inputs[i],'lane-copy',Boolean(at?.copy));setClass(inputs[i],'lane-ended',Boolean(at?.silent));}
      assign(inputs[col],noteLabel(trigger));
      if(!compactView){assign(inputs[col+1],trigger?.macro!=null?macroNumber(trigger.macro):'');assign(inputs[col+2],displayVolume(trigger?.volume));}
    }
  }else{
    const relative=entry.relative[row];
    setText(mode,relative?'REL':'ABS');
    setAttr(mode,'data-relative',relative);
    assign(inputs[0],relative?signed(entry.pitches[row]):entry.pitches[row]);
    for(let i=1;i<inputs.length;i++)assign(inputs[i],columnText(entry,inputs[i].dataset.field,row));
    syncColumnModes(node,entry,row);
  }
}

// How long each row lasts. Dim = from the groove, bright = set for this row.
function bindFrames(cell,entry,row,slot,active){
  const drag=resizing?.pattern===entry&&resizing.rows.includes(row);
  const own=drag?resizing.frames:entry.frames?.[row]??null, frames=own??rowFrames(null,(slot>=0?slotGroove(project,slot):null)??projectGroove(project),row);
  setText(cell.firstChild,String(frames));
  setClass(cell,'own',own!==null);
  if(active)setAttr(cell,'data-row',String(row));else cell.removeAttribute('data-row');
  setValue(cell,'tabIndex',active?0:-1);
  setAttr(cell,'aria-label','Row '+row+' lasts '+frames+' step'+(frames===1?'':'s')+(own!==null?', set for this row':', from the groove'));
  setAttr(cell,'title',(own!==null?'Set for this row':'From the groove')+' · '+(frames*150/project.tempo/engineHz(project)).toFixed(3)+' s');
}
// One input serves the whole column, so scrolling never has to move forty of them.
const framesInput=Object.assign(document.createElement('input'),{className:'frames-input',type:'text',inputMode:'numeric',autocomplete:'off',spellcheck:false});
let framesRow=null;
function editFrames(row,typed=null){
  if(!noteEdit&&!timeRows)return note('Turn on Edit mode or Advanced tempo to change how long a row lasts.');
  selectRow(row,undefined,true);
  const cell=playingRow(row)?.querySelector('.frames-cell');
  if(!cell)return;
  framesRow=row;
  framesInput.value=framesInput.defaultValue=String(currentPattern().frames?.[row]??'');
  framesInput.placeholder=cell.firstChild.data??cell.firstChild.textContent;
  framesInput.setAttribute('aria-label','Steps of row '+row+', empty for the groove');
  cell.append(framesInput);
  framesInput.focus({preventScroll:true});
  if(typed!==null){framesInput.value=typed;framesInput.setSelectionRange(typed.length,typed.length);}else framesInput.select();
}
// One number for one row, or a list that fills the rows below it.
function writeFrames(row,text){
  // Lines from a spreadsheet keep their place: an empty one means the groove.
  const list=/\n/.test(text.trim())?text.replace(/\r?\n$/,'').split(/\r?\n/).map(line=>line.trim()):text.trim().split(/[\s,]+/);
  const values=list.map(item=>/^(?:|-+|[·.]+)$/.test(item)?null:parseRowFrames(item)??NaN);
  if(values.some(Number.isNaN))return note('A row lasts 1–'+MAX_FRAMES_PER_ROW+' steps. Empty = the groove.');
  const pattern=currentPattern();
  if(row+values.length>pattern.rows.length)return note('The pasted rows do not fit in this pattern.');
  if(values.every((value,i)=>value===(pattern.frames?.[row+i]??null)))return;
  update(()=>values.forEach((value,i)=>setRowFrames(currentPattern(),row+i,value)),false);
  updateTransport();
  updateGridWindow(true);
}
function closeFrames(commit){
  if(framesRow===null)return;
  const row=framesRow, text=framesInput.value, changed=text!==framesInput.defaultValue;
  framesRow=null;                                  // removing the input blurs it, which comes back here
  framesInput.remove();
  if(commit&&changed)writeFrames(row,text);
}
framesInput.addEventListener('blur',()=>closeFrames(true));
framesInput.addEventListener('paste',event=>{
  const text=event.clipboardData.getData('text/plain');
  if(!/\S[\s,]+\S/.test(text))return;
  event.preventDefault();
  const row=framesRow;closeFrames(false);writeFrames(row,text);editFrames(row);
});
framesInput.addEventListener('keydown',event=>{
  event.stopPropagation();
  const row=framesRow;
  if(event.key==='Escape'){event.preventDefault();closeFrames(false);playingRow(row)?.querySelector('.frames-cell')?.focus({preventScroll:true});return;}
  const step=event.key==='ArrowUp'||event.key==='Enter'&&event.shiftKey?-1:event.key==='ArrowDown'||event.key==='Enter'?1:0;
  if(!step||event.isComposing)return;
  event.preventDefault();closeFrames(true);
  editFrames(Math.max(0,Math.min(rowCount()-1,row+step)));
});

// ---- Selecting a block of cells, and merging it ----
// A block is whole voices by rows, like the merges themselves. all = picked by the row numbers.
let block=null;                                        // {anchor:[row,voice], end:[row,voice], all}
let picking=null;                                      // the pointer that is selecting
const blockArea=()=>{
  if(!block)return null;
  const [r0,v0]=block.anchor,[r1,v1]=block.end, last=activeGridCount()-1;
  const area={top:Math.min(r0,r1,last),bottom:Math.min(last,Math.max(r0,r1)),left:block.all?0:Math.min(v0,v1),right:block.all?VOICES.length-1:Math.max(v0,v1)};
  return growBlock(mergeOf,area);
};
// The rows that share one length when an edge is dragged: just those picked, however far a merged cell reaches.
function rowsWith(row){
  if(!block?.all)return [row];
  const top=Math.min(block.anchor[0],block.end[0]),bottom=Math.max(block.anchor[0],block.end[0]);
  return row>=top&&row<=bottom?Array.from({length:bottom-top+1},(_,i)=>top+i):[row];
}
const blockIsWide=area=>area&&(area.bottom>area.top||area.right>area.left);
// Every column of the block is exactly one merged cell already.
const blockIsMerged=area=>{
  if(!area||area.bottom===area.top)return false;
  for(let voice=area.left;voice<=area.right;voice++){const merge=mergeOf(area.top,voice);if(!merge||merge.row!==area.top||merge.rows!==area.bottom-area.top+1)return false;}
  return true;
};
function syncMergeButton(){
  const button=$('merge-cells'),area=blockArea(),merged=blockIsMerged(area);
  setText(button,merged?'Unmerge':'Merge');setAttr(button,'aria-pressed',merged);
  setText($('block-size'),blockIsWide(area)?(area.bottom-area.top+1)+'R × '+(area.right-area.left+1)+'V':'');
}
function paintBlock(){
  for(const [,node] of gridRows){
    const parts=gridRowParts.get(node);
    if(node.dataset.row!==undefined)markBlock(parts,Number(node.dataset.row));
  }
  syncMergeButton();
}
function markBlock(parts,row){
  const area=parts.blockArea=blockArea(), inside=blockIsWide(area)&&row>=area.top&&row<=area.bottom;
  if(!inside&&!parts.blockMarked)return;
  parts.blockMarked=inside;
  for(let voice=0;voice<VOICES.length;voice++){
    const on=inside&&voice>=area.left&&voice<=area.right;
    for(let i=voice*seqStride();i<(voice+1)*seqStride();i++)setClass(parts.inputs[i],'in-block',on);
  }
  setClass(parts.step.parentNode,'in-block',Boolean(inside&&block.all));
}
// Dense event labels layer within their own voice. Reuse a span once a
// pooled cell needs it; ordinary cells stay bare text nodes.
function bindMergeLabel(cell,height,front){
  setClass(cell,'merge-label-spill',height>0);
  setClass(cell,'label-front',height>0&&front);
  if(!height)return;
  if(cell.firstChild.nodeType===3){
    const label=document.createElement('span');
    label.className='merge-label';
    label.append(cell.firstChild);cell.append(label);
  }
  setStyle(cell,'--merge-label-height',height+'px');
}
// Only mounted rows participate. Cache their displayed merge footprints when
// binding, then change the class only when a voice enters or leaves a merge.
function markPlayingMerges(parts,row){
  const ranges=parts.mergeRanges;
  if(!ranges&&!parts.playingMergeMask)return;
  const mask=mergedPlaybackMask(ranges,row), changed=mask^(parts.playingMergeMask||0);
  if(!changed)return;
  parts.playingMergeMask=mask;
  for(let voice=0;voice<VOICES.length;voice++)if(changed&(1<<voice)){
    const on=Boolean(mask&(1<<voice));
    for(let i=voice*seqStride();i<(voice+1)*seqStride();i++)setClass(parts.inputs[i],'merge-playing',on);
  }
}
// Merged look of a row: the top cell has the text, the rest is blank, and the lines between them are gone.
function bindBlocks(parts,patternIndex,row,slot,active,key,end){
  const lanes=slot>=0&&slotHasLanes(project,slot),scale=scaledRows()?tableScale():null;
  const priorShort=scale&&followsShortRow(scale,key,key-row);
  const short=scale&&scale.height(key)<18;
  if(lanes||project.patterns[patternIndex].merges||parts.merged||parts.labelLayer||priorShort||short){
    let any=false,spill=false;
    const ranges=parts.mergeRanges??(parts.mergeRanges=[]);
    for(let voice=0;voice<VOICES.length;voice++){
      const at=lanes?slotCell(project,slot,row,voice):{pattern:patternIndex,row}, merge=at.silent?null:mergeAt(project.patterns[at.pattern],at.row,voice);
      any||=Boolean(merge);
      // Convert source rows to occurrence-local rows; repeated lanes must not
      // illuminate another repetition of the same source merge.
      const lane=lanes?slotLane(project,slot,voice):null;
      const remaining=lane?laneRows(project.patterns[lane.pattern])-at.row:end-key;
      ranges[voice]=active?displayedMergeRange(merge,row,at.row,Math.min(remaining,end-key)):null;
      const trigger=at.silent?null:project.patterns[at.pattern].rows[at.row][voice];
      const covered=merge?Math.min(merge.rows,end-key,remaining):1;
      const starts=!merge||at.row===merge.row;
      const height=scale&&starts&&trigger&&(short||priorShort)
        ?layeredLabelHeight(scale,key,covered,end)
        :scale&&merge&&starts?mergedLabelHeight(scale,key,covered):0;
      spill||=height>0;
      for(let i=voice*seqStride();i<(voice+1)*seqStride();i++){
        const cell=parts.inputs[i];
        setClass(cell,'merged',Boolean(merge));
        setClass(cell,'merge-under',Boolean(merge&&at.row>merge.row));
        setClass(cell,'merge-open',Boolean(merge&&at.row<merge.row+merge.rows-1));
        bindMergeLabel(cell,height,Boolean(trigger&&(priorShort||short&&height>scale.height(key))));
        if(merge&&at.row===merge.row)setAttr(cell,'aria-rowspan',merge.rows);else if(cell.hasAttribute('aria-rowspan'))cell.removeAttribute('aria-rowspan');
      }
    }
    if(!any)parts.mergeRanges=null;
    parts.merged=any;parts.labelLayer=spill;
    setClass(parts.step.closest('tr'),'merge-label-row',spill);
  }
  markPlayingMerges(parts,active?lastPlayingRow:null);
  if(active)markBlock(parts,row);
  else if(parts.blockMarked){parts.blockMarked=false;for(const cell of parts.inputs)setClass(cell,'in-block',false);setClass(parts.step.parentNode,'in-block',false);}
}
function setBlock(anchor,end,all=false){
  if(block&&block.all===all&&String(block.anchor)===String(anchor)&&String(block.end)===String(end))return;
  block={anchor,end,all};paintBlock();
}
function clearBlock(paint=true){if(!block)return;block=null;if(paint)paintBlock();}
// What the block covers in the patterns it comes from. A lane that ends or starts again inside it cannot be merged as one.
function blockColumns(area){
  const columns=[];
  for(let voice=area.left;voice<=area.right;voice++){
    const at=cellPlace(area.top,voice),rows=area.bottom-area.top+1,last=cellPlace(area.bottom,voice);
    if(at.silent||last.silent||last.pattern!==at.pattern||last.row!==at.row+rows-1){
      if(at.silent&&area.right>area.left)continue;
      note('Voice '+(voice+1)+' ends or starts again inside this selection. Select rows of one pass.');return null;
    }
    columns.push({pattern:at.pattern,row:at.row,rows,voice});
  }
  return columns;
}
function toggleMerge(){
  if(!noteEdit)return note('Turn on Edit mode to merge cells.');
  const area=blockArea();
  if(!area||area.bottom===area.top)return note('Select several rows first: drag over them, or hold Shift and use the arrow keys.');
  const columns=blockColumns(area);if(!columns?.length)return;
  const picked=[[area.top,area.left],[area.bottom,area.right],block.all];
  const done=text=>{renderGridKeepingFocus(picked);note(text);};
  if(blockIsMerged(area)){
    update(()=>columns.forEach(c=>unmergeCells(project.patterns[c.pattern],c.voice,c.row,c.rows)),false);
    return done('Unmerged.');
  }
  const apply=between=>{
    update(()=>columns.forEach(c=>mergeCells(project.patterns[c.pattern],c.voice,c.row,c.rows,between)),false);
    done(between?'Every note is merged with the empty rows after it.':'Merged '+(area.bottom-area.top+1)+' rows.');
  };
  // One cell keeps the first note of each voice. With an empty first row, that note moves to the top.
  let below=0,moved=0;
  for(const c of columns){
    const pattern=project.patterns[c.pattern],count=eventsBelow(pattern,c.voice,c.row,c.rows);
    below+=count;if(count&&!pattern.rows[c.row][c.voice])moved++;
  }
  if(!below)return apply(false);
  const lost=below-moved,notes=n=>n===1?'1 note':n+' notes';
  const one=[moved?(moved===1?'the first note moves to the top and plays earlier':moved+' notes move to the top and play earlier'):'',lost?notes(lost)+(lost===1?' is':' are')+' removed':''].filter(Boolean).join(', ');
  openDialog('Merge cells','<p>'+(below===1?'There is a note':'There are '+below+' notes')+' below the first row of this selection.</p>'
    +'<div class="dialog-actions"><button id="merge-between" class="button play">Merge between notes</button><button id="merge-one" class="button">'+(lost?'One cell, keep the first note':moved===1?'One cell, move the note to the top':'One cell, move the notes to the top')+'</button></div>'
    +'<p>“Between notes” merges every note with the empty rows after it. Nothing you hear changes.</p><p>“One cell”: '+one+'.</p>');
  $('merge-between').addEventListener('click',()=>{$('dialog').close();apply(true);});
  $('merge-one').addEventListener('click',()=>{$('dialog').close();apply(false);});
}
// Edits leave the selection as it is.
function renderGridKeepingFocus(picked){
  updateGridWindow(true);
  extending=true;
  if(picked[2])playingRow(picked[0][0])?.querySelector('.row-select').focus({preventScroll:true});else focusSequenceCell(...picked[0]);
  extending=false;
  setBlock(...picked);paintBlock();
}
function clearBlockCells(){
  const area=blockArea(),columns=blockColumns(area);if(!columns)return;
  update(()=>columns.forEach(c=>{for(let i=0;i<c.rows;i++)project.patterns[c.pattern].rows[c.row+i][c.voice]=null;}),false);
  renderGridKeepingFocus([[area.top,area.left],[area.bottom,area.right],block.all]);note('Cleared.');
}
function blockText(area){
  const lines=[];
  for(let row=area.top;row<=area.bottom;row++){
    const line=[];
    for(let voice=area.left;voice<=area.right;voice++){const cell=cellAt(row,voice);line.push(noteLabel(cell));if(!compactView)line.push(cell?.macro!=null?macroNumber(cell.macro):'',displayVolume(cell?.volume));}
    lines.push(line.join('\t'));
  }
  return lines.join('\n');
}
const pickable=target=>{
  const cell=target?.closest?.('#tracker-rows td.cell-input[data-row],#tracker-rows .row-select[data-row]');
  return cell&&tab==='sequence'?{row:Number(cell.dataset.row),voice:cell.dataset.voice===undefined?null:Number(cell.dataset.voice)}:null;
};
function pickTo(x,y){
  const box=$('grid-scroll').getBoundingClientRect(),head=$('tracker').tHead.getBoundingClientRect().bottom;
  const at=pickable(document.elementFromPoint(Math.max(box.left+2,Math.min(box.right-2,x)),Math.max(head+2,Math.min(box.bottom-3,y))));
  if(!at)return;
  const voice=block.all?0:at.voice??block.end[1];
  setBlock(block.anchor,[at.row,voice],block.all);
}
$('tracker').addEventListener('pointerdown',event=>{
  const at=pickable(event.target);
  if(!at||event.button!==0)return;
  const all=at.voice===null, here=[at.row,at.voice??0];
  if(event.shiftKey&&event.pointerType!=='touch'){
    setBlock(block&&block.all===all?block.anchor:[selected,all?0:selectedVoice],here,all);
    picking={id:event.pointerId,active:true};
    return;
  }
  const start=()=>{setBlock(here,here,all);picking.active=true;};
  picking={id:event.pointerId,x:event.clientX,y:event.clientY,start,touch:event.pointerType==='touch'};
  // A finger scrolls. Holding it still first starts a selection.
  if(picking.touch)picking.timer=setTimeout(()=>{picking.timer=0;start();navigator.vibrate?.(12);},420);
});
$('tracker').addEventListener('mousedown',event=>{if(event.shiftKey&&pickable(event.target))event.preventDefault();});
$('tracker').addEventListener('contextmenu',event=>{if(picking?.touch&&picking.active)event.preventDefault();});
$('tracker').addEventListener('touchmove',event=>{if(picking?.active)event.preventDefault();},{passive:false});
document.addEventListener('pointermove',event=>{
  if(!picking||event.pointerId!==picking.id)return;
  if(!picking.active){
    if(Math.hypot(event.clientX-picking.x,event.clientY-picking.y)<5)return;
    if(picking.touch){clearTimeout(picking.timer);picking=null;return;}
    picking.start();
  }
  picking.at=[event.clientX,event.clientY];
  pickTo(...picking.at);
  if(!picking.scrolling)picking.scrolling=requestAnimationFrame(scrollPicking);
});
// Past the upper or lower edge the table scrolls along.
function scrollPicking(){
  if(!picking?.active||!picking.at||followingRow()&&playing){if(picking)picking.scrolling=0;return;}
  const box=$('grid-scroll'),rect=box.getBoundingClientRect(),top=$('tracker').tHead.getBoundingClientRect().bottom,y=picking.at[1];
  const speed=y<top?y-top:y>rect.bottom?y-rect.bottom:0;
  if(speed){box.scrollTop+=Math.max(-24,Math.min(24,speed/2));updateGridWindow();pickTo(...picking.at);}
  picking.scrolling=requestAnimationFrame(scrollPicking);
}
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,event=>{
  if(!picking||event.pointerId!==picking.id)return;
  clearTimeout(picking.timer);cancelAnimationFrame(picking.scrolling);
  // A plain click selects one cell; focusing it already did that.
  picking=null;
});
document.addEventListener('copy',event=>{
  const area=blockArea();
  if(tab!=='sequence'||!blockIsWide(area)||!$('tracker').contains(document.activeElement))return;
  event.preventDefault();event.clipboardData.setData('text/plain',blockText(area));
  note('Copied '+(area.bottom-area.top+1)+' rows.');
});

// ---- Advanced tempo: dragging the lower edge of a row, like resizing rows in a spreadsheet ----
const rowTip=Object.assign(document.createElement('output'),{className:'row-tip',hidden:true});document.body.append(rowTip);
$('tracker').addEventListener('pointerdown',event=>{
  if(!event.target.matches('.row-grip')||event.button!==0)return;
  const node=event.target.closest('tr');if(node.dataset.row===undefined)return;
  closeFrames(true);
  event.preventDefault();event.stopImmediatePropagation();
  const row=Number(node.dataset.row),pattern=currentPattern(),rows=rowsWith(row);
  const groove=slotGroove(project,viewSlot())??projectGroove(project), main=projectGroove(project);
  const perPixel=main.reduce((sum,n)=>sum+n,0)/main.length/(stepHeight*rowZoom), from=rowFrames(pattern,groove,row), y=event.clientY;
  const handle=event.target;handle.setPointerCapture(event.pointerId);
  let drawing=0;
  const show=(x,y)=>{
    const frames=resizing.frames;
    rowTip.hidden=false;rowTip.textContent=frames+' step'+(frames===1?'':'s')+' · '+(frames*150/project.tempo/engineHz(project)).toFixed(3)+' s'+(rows.length>1?' × '+rows.length:'');
    rowTip.style.transform='translate('+Math.round(x+14)+'px,'+Math.round(y+10)+'px)';
  };
  const redraw=()=>{drawing=0;rowScales.clear();markerGeometry=null;updateGridWindow(true);invalidateRainTiles();requestPlot();};
  const move=e=>{
    const frames=Math.max(1,Math.min(MAX_FRAMES_PER_ROW,Math.round(from+(e.clientY-y)*perPixel)));
    if(!resizing&&frames===from)return;
    if(resizing?.frames!==frames){resizing={pattern,rows,frames};if(!drawing)drawing=requestAnimationFrame(redraw);}
    show(e.clientX,e.clientY);
  };
  const end=keep=>{
    cancelAnimationFrame(drawing);handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',cancel);document.removeEventListener('keydown',escape,true);
    rowTip.hidden=true;
    const frames=resizing?.frames;resizing=null;
    if(frames===undefined)return;
    if(keep)update(()=>rows.forEach(i=>setRowFrames(currentPattern(),i,frames)),false);
    redraw();updateTransport();syncChartScroll();
  };
  const up=()=>end(true), cancel=()=>end(false), escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end(false);}};
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',cancel);document.addEventListener('keydown',escape,true);
},true);

// ---- Edit mode: dragging the line between two cells of a voice, from row to row ----
// The note below the line starts at another row, or with Shift everything below it moves along.
const edgeLine=Object.assign(document.createElement('div'),{className:'edge-line',hidden:true});document.body.append(edgeLine);
let sliding=null;
function placeEdge(row,voice,along=false){
  const last=row>=rowCount(), cells=playingRow(last?row-1:row)?.querySelectorAll('[data-voice="'+voice+'"]');
  if(cells?.length!==3)return hideEdge();
  const a=cells[0].getBoundingClientRect(),b=cells[2].getBoundingClientRect(),box=$('grid-scroll').getBoundingClientRect(),y=last?a.bottom:a.top;
  const left=Math.max(a.left,box.left),right=Math.min(b.right,box.right);
  edgeLine.hidden=y<$('tracker').tHead.getBoundingClientRect().bottom-2||y>box.bottom||right<=left;
  setClass(edgeLine,'along',along);
  edgeLine.style.cssText='width:'+(right-left)+'px;transform:translate('+left+'px,'+(y-1.5)+'px);--voice:'+colors[voice];
}
function hideEdge(){edgeLine.hidden=true;$('tracker').style.cursor='';}
// The line under the pointer: {row, voice, pattern, at: its row in that pattern}
function edgeUnder(event){
  if(tab!=='sequence'||!noteEdit||event.pointerType==='touch')return null;
  const cell=event.target.closest?.('#tracker-rows td.cell-input[data-row]');if(!cell)return null;
  const box=cell.getBoundingClientRect(),zone=Math.min(5,box.height*.3),y=event.clientY-box.top;
  const row=Number(cell.dataset.row)+(y<=zone?0:y>=box.height-zone?1:NaN),voice=Number(cell.dataset.voice);
  if(!(row<rowCount()))return null;
  const at=cellPlace(row,voice);
  return !at.silent&&cellEdge(project.patterns[at.pattern],voice,at.row)?{row,voice,pattern:at.pattern,at:at.row}:null;
}
// Puts the voice back as it was before the drag.
const voiceColumn=(pattern,voice)=>({events:pattern.rows.map(row=>row[voice]),merges:pattern.merges});
function restoreColumn(pattern,voice,{events,merges}){
  events.forEach((event,i)=>{pattern.rows[i][voice]=event;});
  if(merges)pattern.merges=merges;else delete pattern.merges;
}
function moveEdge(edge,to,along){
  update(()=>cellEdge(project.patterns[edge.pattern],edge.voice,edge.at,along).move(to),false);
  const row=Math.min(rowCount()-1,edge.row+to-edge.at);
  renderGridKeepingFocus([[row,edge.voice],[row,edge.voice],false]);updateTransport();syncChartScroll();
}
$('tracker').addEventListener('pointerdown',event=>{
  const edge=event.button===0?edgeUnder(event):null;
  if(!edge)return;
  event.stopImmediatePropagation();                    // a click still puts the cursor in the cell
  const pattern=project.patterns[edge.pattern];
  sliding={...edge,id:event.pointerId,source:pattern,before:voiceColumn(pattern,edge.voice),x:event.clientX,y:event.clientY,to:edge.at,along:false,
    here:[Number(event.target.closest('td').dataset.row),edge.voice],shift:event.shiftKey};
},true);
function slide(){
  const s=sliding;if(!s?.active)return;
  s.frame=requestAnimationFrame(slide);
  if(project.patterns[s.pattern]!==s.source)return endSlide(false);
  const box=$('grid-scroll'),rect=box.getBoundingClientRect(),head=$('tracker').tHead.getBoundingClientRect().bottom;
  const speed=s.y<head?s.y-head:s.y>rect.bottom?s.y-rect.bottom:0;
  if(speed&&!(playing&&followMode)){box.scrollTop+=Math.max(-24,Math.min(24,speed/2));updateGridWindow();}
  const cells=[...$('tracker-rows').querySelectorAll('td.cell-input[data-row][data-voice="'+s.voice+'"][data-field=base]')], x=cells[0]?.getBoundingClientRect().left+2;
  const under=document.elementFromPoint(Math.max(rect.left+2,Math.min(rect.right-3,x)),Math.max(head+2,Math.min(rect.bottom-3,s.y)))?.closest?.('#tracker-rows tr[data-row]');
  if(under){
    const area=under.getBoundingClientRect(),row=Number(under.dataset.row)+(s.y>area.top+area.height/2?1:0);
    if(row!==s.over||s.shift!==s.along){                // always from how it was before the drag
      restoreIfMoved(s);
      const edge=cellEdge(s.source,s.voice,s.at,s.shift),to=Math.max(edge.min,Math.min(edge.max,s.at+row-s.row));
      const changed=to!==s.to||s.shift!==s.along;
      s.over=row;s.to=to;s.along=s.shift;s.event=edge.event;
      if(to!==s.at)edge.move(to);
      if(changed){updateGridWindow(true);refreshPlot();}
    }
  }
  const by=s.to-s.at,row=s.row+by;
  placeEdge(row,s.voice,s.along);
  rowTip.hidden=false;
  rowTip.textContent=(noteLabel(s.event)?noteLabel(s.event)+' · ':'')+(by?stepNumber(s.row)+' → '+stepNumber(row)+' · '+Math.abs(by)+' row'+(Math.abs(by)===1?'':'s')+(by<0?' up':' down'):'row '+stepNumber(row))+(s.along?' · with all after it':'');
  rowTip.style.transform='translate('+Math.round(s.x+14)+'px,'+Math.round(s.y-38)+'px)';   // clear of the note
}
const restoreIfMoved=s=>{if(s.to!==s.at)restoreColumn(s.source,s.voice,s.before);};
function endSlide(keep){
  const s=sliding;if(!s)return;
  sliding=null;cancelAnimationFrame(s.frame);hideEdge();
  if(!s.active){if(keep&&s.shift)setBlock(block?.all===false?block.anchor:[selected,selectedVoice],s.here);return;}
  rowTip.hidden=true;document.body.classList.remove('sliding-edge');
  restoreIfMoved(s);
  if(keep&&s.to!==s.at)return moveEdge(s,s.to,s.along);
  if(playing)trimSequenceBuffer();
  updateGridWindow(true);refreshPlot();
}
document.addEventListener('pointermove',event=>{
  if(!sliding){
    const edge=event.buttons?null:edgeUnder(event);
    if(!edge){if(!edgeLine.hidden||$('tracker').style.cursor)hideEdge();return;}
    $('tracker').style.cursor='row-resize';
    if(playing&&followMode)edgeLine.hidden=true;else placeEdge(edge.row,edge.voice);
    return;
  }
  if(event.pointerId!==sliding.id)return;
  if(!sliding.active){
    if(Math.abs(event.clientY-sliding.y)<4)return;
    sliding.active=true;closeFrames(true);document.body.classList.add('sliding-edge');sliding.frame=requestAnimationFrame(slide);
  }
  sliding.x=event.clientX;sliding.y=event.clientY;sliding.shift=event.shiftKey;
});
document.addEventListener('pointerup',event=>{if(event.pointerId===sliding?.id)endSlide(true);});
document.addEventListener('pointercancel',event=>{if(event.pointerId===sliding?.id)endSlide(false);});
document.addEventListener('keydown',event=>{
  if(!sliding?.active)return;
  if(event.key==='Shift')sliding.shift=true;
  else if(event.key==='Escape')endSlide(false);
  event.preventDefault();event.stopImmediatePropagation();
},true);
document.addEventListener('keyup',event=>{if(sliding?.active&&event.key==='Shift')sliding.shift=false;},true);
$('grid-scroll').addEventListener('scroll',()=>{if(!sliding&&!edgeLine.hidden)hideEdge();});
$('merge-cells').addEventListener('pointerdown',event=>event.preventDefault());       // keep the focus in the table
$('merge-cells').addEventListener('click',toggleMerge);
$('show-frames').addEventListener('click',()=>{
  closeFrames(true);framesShown=!framesShown;
  try{browserStorage?.setItem('tracker-frames-column',framesShown?'1':'0');}catch{}
  renderGrid();syncChartScroll();
});
$('compact-view').addEventListener('click',()=>{
  closeFrames(true);compactView=!compactView;
  try{browserStorage?.setItem('tracker-compact-view',compactView?'1':'0');}catch{}
  panelSplitter.refresh();renderGrid();syncChartScroll();requestPlot();
});
$('tempo-rows').addEventListener('click',()=>{
  changeRowView(()=>{timeRows=!timeRows;});
  if(timeRows)note('Row height = how long the row lasts. Drag the line under a number in Rows or Steps to change it.');
});

function refreshGridGeometry() {
  const box=$('grid-scroll'),header=$('tracker').tHead;
  gridViewportHeight=Math.max(stepHeight,box.clientHeight-(header?.offsetHeight||0));
}

function gridMarkerTop(row) {
  if(scaledRows())return gridFollowPad+gridTop(activeGridIndex(row))-(gridResting()?gridCenterScroll(row):$('grid-scroll').scrollTop);
  if(gridResting()){
    // Where the row would be, had the table followed it.
    const index=activeGridIndex(row);
    return rowTop(index,stepHeight,gridFollowPad,centerScroll(index,stepHeight,gridFollowPad,gridViewportHeight));
  }
  return rowTop(activeGridIndex(row),stepHeight,gridFollowPad,$('grid-scroll').scrollTop);
}

let gridRowOffset=null;
// The header keeps the real table column widths. Copy them to the sequence rows.
function alignGridColumns(){
  const table=$('tracker'),head=table.tHead;
  if(tab!=='sequence'||!head)return;
  const cells=[head.rows[0].cells[0],...(framesShown?[head.rows[0].cells[1]]:[]),...head.rows[1].cells];
  setText(gridColumnRule,'#tracker-rows > tr{grid-template-columns:'+cells.map(cell=>cell.getBoundingClientRect().width+'px').join(' ')
    +'}#tracker-rows{--head-height:'+head.offsetHeight+'px}');
}

function updateGridWindow(force=false,scrollOverride=null) {
  if(gridUpdating||!gridEntry||!$('tracker-rows'))return;
  const box=$('grid-scroll'),body=$('tracker-rows'),base=gridSpanStart(),count=gridSpanCount();
  const scaled=scaledRows(), scale=tableScale(), origin=scale.y(base), top=index=>scale.y(base+index)-origin;
  const range=scaled?windowScaledRows(count,top,y=>scale.at(y+origin)-base,gridFollowPad,scrollOverride??box.scrollTop,gridViewportHeight,force?null:gridRange,8,7)
    :windowRows(count,stepHeight,gridFollowPad,scrollOverride??box.scrollTop,gridViewportHeight,force?null:gridRange);
  if(!force&&range===gridRange&&scrollOverride===null)return;
  gridUpdating=true;
  try {
    const first=base+range.start,end=base+range.end;
    for(const [key,node] of gridRows){
      if(key>=first&&key<end)continue;
      const focused=document.activeElement;
      if(node.contains(focused))focused.blur();
      node.remove();gridRows.delete(key);gridPool.push(node);
    }
    // One offset on the row group, never a style per row: in Chrome,
    // unique inline offsets on rows made their style updates many times slower.
    // The group itself stays put, so mounted rows keep their painted pixels.
    const grouped=tab==='sequence';
    if(grouped){
      const offset=top(range.start)+'px';
      if(gridRowOffset!==offset){gridRowOffset=offset;body.style.paddingTop=offset;}
    }
    let next=null;
    for(let key=end-1;key>=first;key--){
      let node=gridRows.get(key);
      if(!node){
        node=gridPool.pop()||makeGridRow();
        bindGridRow(node,key,true);
        body.insertBefore(node,next);gridRows.set(key,node);
      }else bindGridRow(node,key,force);
      next=node;
    }
    for(const [id,height] of [['grid-before',top(grouped?count:range.start)],['grid-after',grouped?0:top(count)-top(range.end)]]){
      const spacer=$(id);
      setValue(spacer,'hidden',!height);setStyle(spacer,'--virtual-height',height+'px');
    }
    if(gridPool.length>4)gridPool.length=4;
    gridRange=range;
    if(scrollOverride!==null&&box.scrollTop!==scrollOverride)box.scrollTop=scrollOverride;
  } finally {gridUpdating=false;}
}

function macroHead(full) {
  const columns=[['Duty','0–255','duty'],['Volume','0–255','volume'],['Noise','0–255','noise','LFSR clock from 0, the lowest, with a switch per step'],
    ...(full?[['Pan','L − · 0 · + R','pan','−127 left, 0 center, +127 right'],['Phase','256 = 1 wave','phase','Applied when a step starts'],['Fine','1/256 step','fine','Fine pitch, −128 to +127: 256 make one pitch step']]:[])];
  const whole=field=>'<button type="button" class="whole-column" data-whole-column="'+field+'" title="Switch every step of this column between ABS and REL">ABS / REL</button>';
  return '<tr><th rowspan="2" scope="col" class="steps-head">'+stepHeading()+'</th><th scope="col">Mode</th><th scope="col">Pitch byte</th>'
      +columns.map(([name,,,title])=>'<th scope="col"'+(title?' title="'+title+'"':'')+'>'+name+'</th>').join('')
      +'</tr><tr><th scope="col" class="sub-head">ABS / REL</th><th scope="col" class="sub-head">¼ semitone</th>'
      +columns.map(([,range,field])=>'<th scope="col" class="sub-head">'+(full?whole(field):field==='noise'?'':range)+(field==='noise'?'<button type="button" class="whole-column" data-whole-column="noise-switch" title="Switch noise on or off in every step">ON / OFF</button>':'')+'</th>').join('')+'</tr>';
}
function renderGrid(force=true) {
  const seq = tab === 'sequence';
  const entry = bankItems()[itemIndex()];
  const table = $('tracker');
  table.className = 'tracker' + (seq ? (noteEdit ? ' note-editing' : '') : ' macro'+(fullMacro()?' full-columns':'')+(macroEdit?' macro-editing':''))+(scaledRows()?' time-rows':'')+(seq&&framesShown?' with-frames':'')+(seq&&compactView?' compact-notes':'');
  table.setAttribute('aria-label', seq ? 'Sequence trigger spreadsheet' : 'Macro step spreadsheet');
  showKept();

  const full=!seq&&fullMacro(), modeKey=tab+(seq?':'+VOICES.length+(framesShown?':frames':'')+(compactView?':compact':''):full?':full':'');
  if(gridMode!==modeKey){
  $('rain-steps').innerHTML=stepHeading();
  const head = seq
    ? '<tr>' + (framesShown ? '<th rowspan="2" scope="col" class="frames-head" title="How many steps each row lasts. One step is one tick of the engine clock. Dim: from the groove. Bright: set for this row.">Steps</th>' : '') + '<th rowspan="2" scope="col" class="steps-head">' + stepHeading() + '</th>' + VOICES.map((_, voice) =>
        '<th colspan="'+seqStride()+'" scope="colgroup" class="voice-head" style="' + voiceStyle(voice) + '"><button class="voice-toggle" data-header-voice="' + voice + '" aria-pressed="false"><span class="voice-label-full">Voice ' + (voice + 1) + '</span><span class="voice-label-short" aria-hidden="true">V' + (voice + 1) + '</span></button><small class="lane-tag" hidden></small></th>').join('')
      + '</tr><tr>' + VOICES.map(() => '<th scope="col" class="sub-head'+(compactView?' voice-end':'')+'" title="Base pitch">Note</th>'+(compactView?'':'<th scope="col" class="sub-head macro-head" title="Macro" aria-label="Macro">Mac<span>ro</span></th><th scope="col" class="sub-head voice-end vol-head" title="Inline volume '+(decimalSteps?'0–15 (0–F keys)':'0–F')+'" aria-label="Volume">V<span>ol</span></th>')).join('') + '</tr>'
    : macroHead(full);
  const columns = (seq&&framesShown?'<col class="frames-col">':'') + '<col class="row-col" style="width:' + (seq ? '38' : '62') + 'px">' + (seq ? Array(VOICES.length).fill('<col class="note-col">'+(compactView?'':'<col class="sfx-col"><col class="vol-col">')).join('') : '<col>'.repeat(1+macroFieldList().length));
  const spacer = seq ? '<tbody class="follow-spacer" aria-hidden="true"><tr><td colspan="'+(1+framesShown+seqStride()*VOICES.length)+'"></td></tr></tbody>' : '';

    const virtual=(id)=>'<tbody class="virtual-spacer" id="'+id+'" aria-hidden="true" hidden><tr><td colspan="'+(seq?1+framesShown+seqStride()*VOICES.length:3+macroFieldList().length-1)+'"></td></tr></tbody>';
    // Macro and sequence rows use different structures; only switch the header and
    // pool when switching tabs, not when changing the pattern within a tab.
    table.innerHTML='<colgroup>'+columns+'</colgroup><thead>'+head+'</thead>'+spacer+virtual('grid-before')
      +'<tbody id="tracker-rows"></tbody>'+virtual('grid-after')+spacer;
    gridMode=modeKey;gridRows.clear();gridPool=[];gridRange=null;gridRowOffset=null;
    alignGridColumns();
  }
  if(gridEntry!==entry){
    const focused=document.activeElement;
    if(table.contains(focused)&&focused.closest('#tracker-rows')){
      // The old pattern is no longer selected; do not commit a stale edit to the new one.
      if(focused.matches('.cell-input'))focused.defaultValue=focused.value;
      focused.blur();
    }
  }
  if(gridEntry!==entry)clearBlock(false);
  gridEntry=entry;
  markerGeometry=null;
  lastPlayingRow=null;
  refreshGridGeometry();
  setFollowPadding(followingRow(),force);
  setAttr(table,'aria-rowcount',gridSpanCount()+2);
  alignVoiceScopes();
  updatePlayingRow(false);
  if(followingRow())centerFollowRow(currentFrame.row,false);
  setVoiceHeads();
  syncRowView();
}

function playingRow(row) {
  return gridRows.get(activeGridKey(row));
}

function keepRowVisible(row) {
  if(!inRange(row,0,activeGridCount()-1))return;
  const box=$('grid-scroll');
  const target=gridVisibleScroll(row,gridFollowPad,box.scrollTop);
  updateGridWindow(false,target);
}

function followingRow() {
  return tab === 'sequence' && followMode && currentFrame?.row != null
    && (!songMode() || currentFrame.patternIndex === patternIndex);
}

function setFollowPadding(active,force=false) {
  const box = $('grid-scroll');
  markerGeometry=null;
  const wasActive = box.classList.contains('follow-active');
  setClass(box,'follow-active',active);
  const contextChanged=refreshGridContext(active);
  setAttr($('tracker'),'aria-rowcount',gridSpanCount()+2);
  gridFollowPad=active?Math.max(0,(gridViewportHeight-stepHeight)/2):0;
  if(active)setStyle(box,'--follow-pad',gridFollowPad+'px');
  else if(wasActive)box.style.removeProperty('--follow-pad');
  // Mount the next window at its destination before changing the native scroll
  // offset. Absolute row keys make preloaded overlap survive an occurrence change.
  if(active&&(contextChanged||force)) {
    const target=gridCenterScroll(currentFrame.row);
    updateGridWindow(force,target);
  }else if(wasActive&&!active){
    updateGridWindow(force,gridVisibleScroll(selected,0,box.scrollTop));
  }else updateGridWindow(force);
  return wasActive!==Boolean(active)||contextChanged;
}

function centerFollowRow(row, moveSelection = true) {
  if(!inRange(row,0,rowCount()-1))return;
  const box=$('grid-scroll');
  const focused = document.activeElement;
  const field = focused?.dataset?.field;
  const voice = focused?.dataset?.voice;
  const wasGrid = $('tracker').contains(focused);
  const wasRowSelect=focused?.classList.contains('row-select');
  const moved=moveSelection&&selected!==row;
  if(moved){
    playingRow(selected)?.classList.remove('selected');
    selected=row;
    updateInspect();
  }
  markerGeometry=null;
  const scroll=gridCenterScroll(row);
  updateGridWindow(false,scroll);
  const item=playingRow(row);
  if(moved&&item){
    item.classList.add('selected');
    if(wasGrid&&field&&voice!==undefined)
      item.querySelector('[data-field="'+field+'"][data-voice="'+voice+'"]')?.focus({preventScroll:true});
    else if(wasGrid&&wasRowSelect)item.querySelector('.row-select')?.focus({preventScroll:true});
  }
}

function selectRow(row, voice, follow = false) {
  if (!inRange(row, 0, activeGridCount() - 1)) return;
  if (voice !== undefined && tab === 'sequence') {
    selectedVoice = voice;
    setVoiceHeads();
  }
  if (row !== selected) {
    playingRow(selected)?.classList.remove('selected');
    selected = row;
    playingRow(selected)?.classList.add('selected');
  }
  if (follow) {
    if (followingRow() && row === currentFrame.row) centerFollowRow(row, false);
    else keepRowVisible(row);
    syncChartScroll();
  }
  updateInspect();
  requestMacroPreview();
  requestPlot();
}

function specifyCell(row, field, voice, text) {
  if (tab === 'sequence') {
    const existing = cellAt(row, voice);
    if (field === 'base' && keyFromText(text)) return {existing,next:editSequenceCell(existing,field,keyFromText(text))};
    if (text === '' || /^(?:-+|[·.]+)$/.test(text)) return {existing,next:editSequenceCell(existing,field,null)};
    if (field === 'base') {
      const pitch = parsePitch(text);
      if (pitch === null) throw new Error('Pitch must be a byte (0–255) or a note such as C-4+1.');
      return {existing, next: noteCell(existing, pitch, macroIndex, project.autoMacro)};
    }
    if (field === 'volume') return {existing,next:editSequenceCell(existing,field,parseInlineVolume(text))};
    const value=macroIndexFromText(text,decimalSteps);
    if (!inRange(value,0,project.macros.length-1)) throw new Error('Choose an existing macro.');
    return {existing,next:editSequenceCell(existing,field,value)};
  }
  const macro = currentMacro(), relative = macro.relative[row];
  const value = integer(text.replace(/^\+/, ''));
  if (field !== 'pitch') {
    const next = parseColumn(macro, field, row, value);
    if (next === null) throw new Error(hasSign(macro, field, row) ? (field === 'pan' ? 'Pan takes a number from −127 (left) to +127 (right).' : (field === 'fine' ? 'Fine' : 'A REL step') + ' takes a number from −128 to +127.') : 'Enter a number from 0 to 255.');
    return {existing: columnValue(macro, field, row), next};
  }
  const stored = macroPitchByte(value,relative);
  if (stored === null) throw new Error('Enter a pitch byte from 0 to 255 or a signed REL offset from −128 to +127.');
  return {existing: macro.pitches[row], next: stored};
}

function syncRow(row, voice) {
  const node = playingRow(row);
  if (!node) return;
  if (tab === 'sequence') {
    const trigger = cellAt(row, voice);
    node.querySelector('[data-voice="' + voice + '"][data-field="base"]').value = noteLabel(trigger);
    if(!compactView){
      node.querySelector('[data-voice="' + voice + '"][data-field="macro"]').value = trigger?.macro != null ? macroNumber(trigger.macro) : '';
      node.querySelector('[data-voice="' + voice + '"][data-field="volume"]').value = displayVolume(trigger?.volume);
    }
  } else {
    const macro = currentMacro();
    const mode = node.querySelector('.mode');
    mode.textContent = macro.relative[row] ? 'REL' : 'ABS';
    mode.dataset.relative = macro.relative[row];
    node.querySelector('[data-field=pitch]').value = macro.relative[row] ? signed(macro.pitches[row]) : macro.pitches[row];
    for(const input of node.querySelectorAll('.cell-input:not([data-field=pitch])'))input.value=columnText(macro,input.dataset.field,row);
    syncColumnModes(node,macro,row);
  }
}

function commitCell(input) {
  const {field} = input.dataset;
  const row = Number(input.dataset.row);
  const voice = Number(input.dataset.voice);
  if (input.defaultValue === input.value) return;
  try {
    if (tab === 'macro' && field === 'noise') {
      const text=input.value.trim(), off=NO_NOISE.test(text), next=off?null:specifyCell(row,field,voice,text).next;
      if (off ? noiseSwitch(currentMacro(),row) : true) update(()=>{
        if(!off)writeColumn(columnMacros('noise'),'noise',row,next);
        writeNoiseSwitch(columnMacros('noise'),[row],!off);
      },false);
    } else {
    const {existing, next} = specifyCell(row, field, voice, input.value.trim());
    const identical = tab === 'sequence'
      ? existing?.base === next?.base && existing?.macro === next?.macro && existing?.volume === next?.volume && existing?.key === next?.key
      : existing === next;
    if (!identical && tab === 'sequence') editCell(row, voice, next);
    else if (!identical) {
      update(() => {
        if (field === 'pitch') currentMacro().pitches[row] = next;
        else writeColumn(columnMacros(field),field,row,next);
      }, false);
    }
    }
  } catch (error) {
    note(error.message);
  }
  syncRow(row, voice);
  for (const cell of playingRow(row)?.querySelectorAll(tab === 'sequence' ? '[data-voice="' + voice + '"]' : 'input') || []) {
    cell.defaultValue = cell.value;
  }
  updateInspect();
}

function pasteGrid(input, text) {
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/).map(line => line.split('\t'));
  if (lines.length < 2 && lines[0].length < 2) return false;
  const start = Number(input.dataset.row);
  const voiceStart = Number(input.dataset.voice);
  const pastedField=input.dataset.field;
  const offset = tab === 'sequence' ? voiceStart * seqStride() + visibleSeqFields().indexOf(input.dataset.field) : macroFieldList().indexOf(input.dataset.field);
  const seq = tab === 'sequence';
  const entry = bankItems()[itemIndex()];
  const staged = seq ? new Map() : clone(entry);
  const stage = pattern => staged.get(pattern) ?? staged.set(pattern, clone(project.patterns[pattern])).get(pattern);
  try {
    for (let y = 0; y < lines.length; y++) {
      const row = start + y;
      if (row >= rowCount() || offset + lines[y].length > (seq ? VOICES.length*seqStride() : macroFieldList().length)) throw new Error('The pasted cells do not fit in this sheet.');
      for (let x = 0; x < lines[y].length; x++) {
        const column = offset + x;
        const value = lines[y][x].trim();
        if (seq) {
          const voice = Math.floor(column / seqStride()), field=visibleSeqFields()[column%seqStride()];
          const at=cellPlace(row,voice);
          if(at.silent)throw new Error('Voice '+(voice+1)+' has ended at row '+row+' of this slot.');
          const target=stage(at.pattern).rows[at.row], existing=target[voice];
          const key=field==='base'?keyFromText(value):null, empty=!key&&(value === '' || /^(?:-+|[·.]+)$/.test(value));
          let parsed=key;
          if(!empty&&!key) {
            if(field==='base') {parsed=parsePitch(value);if(parsed===null)throw new Error('Invalid pitch in pasted row '+row+'.');}
            else if(field==='volume') parsed=parseInlineVolume(value);
            else {parsed=macroIndexFromText(value,decimalSteps);if(!inRange(parsed,0,project.macros.length-1))throw new Error('Unknown macro in pasted row '+row+'.');}
          }
          target[voice]=editSequenceCell(existing,field,parsed);
        } else {
          const field = macroFieldList()[column];
          if(field==='noise'){
            const off=NO_NOISE.test(value);
            if(!off)writeColumn([staged],field,row,specifyCell(row,field,0,value).next);
            writeNoiseSwitch([staged],[row],!off);
            continue;
          }
          const {next} = specifyCell(row, field, 0, value);
          if(field==='pitch')staged.pitches[row]=next;else writeColumn([staged],field,row,next);
        }
      }
    }
    update(() => { if(seq)for(const [pattern,cells] of staged)Object.assign(project.patterns[pattern],cells);else{if(staged.noise)writeNoiseSwitch(columnMacros('noise'),[],true);commitComponentValues(entry,staged);} }, false);
    renderGrid();
    keepRowVisible(start);
    const nextInput = playingRow(start)?.querySelector('[data-field="' + pastedField + '"][data-voice="' + voiceStart + '"]');
    nextInput?.focus({preventScroll: true});
    note('Pasted ' + lines.length + (lines.length === 1 ? ' row.' : ' rows.'));
  } catch (error) {
    note(error.message);
  }
  return true;
}

function updateButtons() {
  $('undo').disabled = past.length === 0;
  $('redo').disabled = future.length === 0;
  updateInspect();
}

function changeVoiceCount(count){
  if(!Number.isInteger(count)||count<1||count>MAX_VOICES||count===VOICES.length)return;
  const apply=()=>{resetTransport(false);orderClipboard=null;update(()=>resizeProjectVoices(project,count));note('Voice count: '+count);};
  if(count<VOICES.length&&project.patterns.some(p=>p.rows.some(r=>r.slice(count).some(c=>c!=null)))){
    $('voice-count').value=String(VOICES.length);
    openDialog('Remove voices?', '<p>Voices '+(count+1)+'–'+VOICES.length+' contain sequence data. Reducing the count removes those cells from all patterns. Undo restores them.</p><div class="dialog-actions"><button id="confirm-voices" class="button">Remove voices</button><button id="cancel-voices" class="button">Cancel</button></div>');
    $('confirm-voices').addEventListener('click',()=>{$('dialog').close();apply();});
    $('cancel-voices').addEventListener('click',()=>$('dialog').close());
  }else apply();
}
function syncVoiceLayout(){
  const count=voiceCount(project);
  if(count!==VOICES.length){
    scopeClicks.clear();
    silence(true);stopAuditions();disposeOscillators();
    sequenceDestination?.disconnect();
    for(const bus of voiceBuses)bus.disconnect();
    for(const analyser of voiceAnalysers)analyser.disconnect();
    previewBus?.disconnect();previewAnalyser?.disconnect();
    sequenceStereo?.disconnect();sequenceStereo=null;
    sequenceDestination=undefined;voiceBuses=[];voiceAnalysers=[];previewBus=undefined;previewAnalyser=undefined;
    VOICES=voiceLabels(count);
    for(let i=count;i<MAX_VOICES;i++)mutedVoices[i]=false;
    soloState=resizeSolo(soloState,count);
    selectedVoice=Math.min(selectedVoice,count-1);
    clock=newClock(count);compareClock=newClock(count);currentFrame=null;meterFrame=null;
    frames=[];compareFrames=[];invalidateRainTiles();prepareScopes();
    if(count>4&&!rainLayoutChosen)unifiedRain=true; // default for first expanded view; honor saved selection
  }
  const workspace=$('workspace-pane');
  workspace.style.setProperty('--voice-count',String(count));
  workspace.classList.toggle('wide-voices',count>4);
  workspace.dataset.tab=tab;
  $('touch-piano').hidden=tab!=='macro';
  setClass($('scope-panel'),'has-touch-piano',tab==='macro');
  panelSplitter?.refresh();
  $('tracker').style.setProperty('--voice-count',String(count));
  $('tracker-brand-subtitle').textContent=count+'-voice PWM sequencer';
  $('voice-scope-panel').setAttribute('aria-label',tab==='macro'?'Macro pitch overview':count+' individual voice oscilloscopes');
  $('voice-scope-viewport').hidden=tab==='macro';
  $('macro-pitch-overview').hidden=tab!=='macro';
  updateRainWidth();
}
function updateRainWidth(){
  const count=rainVoiceCount(),wide=count>4&&!unifiedRain;
  $('rain-content').style.setProperty('--voice-count',String(count));
  $('rain-content').style.minWidth=wide?(chartGutter+count*86)+'px':'';
  $('rain-scroll').classList.toggle('wide-rain',wide);
}
function render() {
  refreshNoiseMode();
  syncVoiceLayout();
  syncVoiceGains(true);
  syncSongHeading();
  for (const name of ['sequence', 'macro', 'mixer']) {
    const button = $('tab-' + name);
    button.setAttribute('aria-selected', openTab() === name);
    button.tabIndex = openTab() === name ? 0 : -1;
  }
  $('workspace-pane').setAttribute('aria-labelledby', 'tab-' + openTab());
  $('mixer').hidden = !mixerOpen; document.querySelector('.panels').hidden = mixerOpen;
  if (mixerOpen) {mixer.show(); mixer.wake();}
  $('editor-title').textContent = tab === 'sequence' ? 'Pattern editor' : 'Macro steps';
  renderControls();
  renderGrid();
  renderRainControls();
  setVoiceHeads();
  updateButtons();
  updateTransport();
  updateAudioModeButton();
  updateNoteEditButton();
  refreshPlot();
}

function renderRainControls() {
  const items = bankItems();
  updateRainWidth();
  $('rain-options').innerHTML = `
    <button id="unify-rain" class="button" aria-pressed="${unifiedRain}" title="Overlay all voices on one pitch axis">${unifiedRain?'Unified':'Separate'}</button>
    <select id="pitch-view" class="field-control" aria-label="Rainfall pitch view" title="Smooth: scale cached tiles · Smooth-HQ: crisp raster at current zoom · All notes use semitone widths · Snap: one redraw · 88 keys (A0–C8) or Full range: fixed pitch range in either layout">
      <option value="smooth-fast" ${rainPitchView==='smooth-fast'?'selected':''}>Smooth</option>
      <option value="smooth" ${rainPitchView==='smooth'?'selected':''}>Smooth-HQ</option>
      <option value="snap" ${rainPitchView==='snap'?'selected':''}>Snap</option>
      <option value="piano" ${rainPitchView==='piano'?'selected':''}>88 keys</option>
      <option value="full" ${rainPitchView==='full'?'selected':''}>Full range</option>
    </select>
    <select id="compare" class="field-control" aria-label="Compare ${tab === 'sequence' ? 'pattern' : 'macro'}" title="Overlay another ${tab === 'sequence' ? 'pattern' : 'macro'}">
      <option value="">Compare${items.length > 1 ? '…' : ''}</option>
      ${items.map((item, i) => i === itemIndex() ? '' : '<option value="' + i + '"' + (i === compareIndex ? ' selected' : '') + '>' + escape(item.name) + '</option>').join('')}
    </select>
    <select id="color-mode" class="field-control" aria-label="Rainfall coloring" title="Rainfall coloring">
      <option value="default" ${rainfallMode === 'default' ? 'selected' : ''} title="Classic voice color and duty brightness">Default</option>
      <option value="voice" ${rainfallMode === 'voice' ? 'selected' : ''} title="Voice = color · Duty = saturation · Volume = opacity">Voice color</option>
      <option value="duty" ${rainfallMode === 'duty' ? 'selected' : ''} title="Duty = hue · Volume = opacity">Duty hue</option>
      <option value="macro" ${rainfallMode === 'macro' ? 'selected' : ''} title="Macro index = hue · Volume = opacity">Macro hue</option>
    </select>`;
  $('unify-rain').addEventListener('click',()=>{
    unifiedRain=!unifiedRain;
    rainLayoutChosen=true;
    $('unify-rain').setAttribute('aria-pressed',String(unifiedRain));$('unify-rain').textContent=unifiedRain?'Unified':'Separate';
    try{localStorage.setItem('esp32-macro-tracker-unified',String(unifiedRain));}catch{}
    rainVisibleCache=null;updateRainWidth();syncRainAxisMode();
    requestPlot();
  });
  $('pitch-view').addEventListener('change',event=>{
    const next=event.target.value;
    if(!RAIN_PITCH_VIEWS.includes(next))return;
    rainPitchView=next;
    try{localStorage.setItem('esp32-macro-tracker-pitch-view',rainPitchView);}catch{}
    // Only the range cache is invalidated. Existing forecast frames, canvas
    // backing memory, and vertical track positions stay intact.
    rainVisibleCache=null;updateRainWidth();syncRainAxisMode();
    requestPlot();
  });
  $('compare').disabled = items.length < 2;
  if (items.length < 2) $('compare').title = 'Add or duplicate an entry to compare';
  $('compare').addEventListener('change', event => {
    if (tab === 'sequence') resetTransport(false);
    compareIndex = event.target.value === '' ? null : Number(event.target.value);
    if (compareIndex !== null && songMode()) update(() => { project.playMode = 'pattern'; });
    else refreshPlot();
  });
  $('color-mode').addEventListener('change', event => {
    rainfallMode = event.target.value;
    try { localStorage.setItem('esp32-macro-tracker-rainfall-color',rainfallMode); } catch {}
    requestPlot();
  });
}

let meterFrame = null;
let meterScales = [[0,255]];
const auditionMeters = Array(AUDITION_COUNT).fill(null);
const METER_TRAIL = 12;
const auditionTrails = Array.from({length:AUDITION_COUNT}, () => []);
// While a song is running, its registers and voice meters remain song
// meters. When stopped, show one of the keyboard notes in the selected lane.
function visualAuditionSlot(voice) {
  if (auditionState[voice]) return voice;
  if(playing||tab!=='macro')return -1;
  return macroRainNotes.find(note=>note.lane===voice)?.slot??-1;
}
function recordAuditionMeter(voice, sample) {
  auditionMeters[voice] = sample;
  const trail = auditionTrails[voice];
  trail.push(sample);
  if (trail.length > METER_TRAIL + 1) trail.shift();
}
// Render the twelve historical dots per voice into one small canvas instead
// of writing up to 144 CSS properties on 48 individual ghost elements each tick.
// The current marker remains CSS, preserving the existing glow and focus state.
const meterTrailCache = new WeakMap();
function drawMeterTrail({canvas,width,height},voice,history,liveHistory,low,high,muted) {
  if(!width || !height)return;
  const dpr=window.devicePixelRatio||1, w=Math.round(width*dpr), h=Math.round(height*dpr);
  const dots=[];
  for(let age=1;age<=METER_TRAIL;age++){
    const item=history[history.length-1-age];
    const old=liveHistory?item?.voices[voice]:item;
    if(muted||!old?.duty||old.volume===0||(fixedPitchView(rainPitchView)&&(old.pitch<low||old.pitch>high)))continue;
    dots.push([Math.max(0,Math.min(1,(old.pitch-low)/(high-low||1))),rainfallColor(voice,old.duty,rainfallMode,old.macro),(1-age/(METER_TRAIL+1))*.72*rainfallOpacity(old.volume,old.duty,rainfallMode)]);
  }
  const signature=JSON.stringify([w,h,dots]);
  if(meterTrailCache.get(canvas)===signature)return;
  meterTrailCache.set(canvas,signature);
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,width,height);
  // CSS ghosts were 10px wide and inset 2px vertically. Canvas has
  // seven extra pixels on each side to preserve the overhanging markers.
  const y=2,bh=Math.max(1,height-4),shade=ctx.createLinearGradient(0,y,0,y+bh);
  shade.addColorStop(0,'#ffffff30');shade.addColorStop(.45,'#ffffff00');shade.addColorStop(1,'#00000022');
  for(const [pos,color,opacity] of dots){
    ctx.globalAlpha=opacity;
    const x=7+pos*(width-14)-5;
    ctx.fillStyle=color;
    ctx.beginPath();ctx.roundRect(x,y,10,bh,Math.min(3,bh/2));ctx.fill();
    ctx.fillStyle=shade;ctx.fill();
  }
  ctx.globalAlpha=1;
}
// Reuse one transparent compositing layer, so a voice cannot over-brighten
// itself where its history touches its current dot. Only separate voices add.
let sharedMeterLayer=null,sharedMeterSignature='';
function drawSharedMeter(canvas,area,entries) {
  const {width,height}=area;
  if(!width||!height)return;
  const dpr=window.devicePixelRatio||1,w=Math.round(width*dpr),h=Math.round(height*dpr);
  const signature=JSON.stringify([w,h,dpr,entries.map(({geometry,position,color,opacity})=>[meterTrailCache.get(geometry.canvas),geometry.width,position,color,opacity])]);
  if(sharedMeterSignature===signature&&canvas.width===w&&canvas.height===h)return;
  sharedMeterSignature=signature;
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  sharedMeterLayer??=document.createElement('canvas');
  if(sharedMeterLayer.width!==w)sharedMeterLayer.width=w;
  if(sharedMeterLayer.height!==h)sharedMeterLayer.height=h;
  const ctx=canvas.getContext('2d'),layer=sharedMeterLayer.getContext('2d');
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
  ctx.globalCompositeOperation='lighter';
  layer.setTransform(dpr,0,0,dpr,0,0);
  for(const {geometry,position,color,opacity} of entries){
    if(!geometry.width||!geometry.height)continue;
    layer.clearRect(0,0,width,height);
    const source=geometry.canvas,offset=(width-geometry.width)/2;
    // The source rail and its marker are centered identically, including
    // the tighter >4-voice rail margins. Keep their horizontal pitch scale.
    layer.drawImage(source,offset,0,geometry.width,height);
    if(opacity>0){
      const markerWidth=entries.length>4?8:12;
      const x=offset+7+position*(geometry.width-14)-markerWidth/2;
      layer.globalAlpha=opacity;
      layer.fillStyle=color;layer.beginPath();
      layer.roundRect(x,2,markerWidth,height-4,3);
      layer.fill();layer.globalAlpha=1;
    }
    ctx.drawImage(sharedMeterLayer,0,0);
  }
  ctx.globalCompositeOperation='source-over';
}
function updateVoiceMeters(shown=meterFrame) {
  const buttons=$('rain-voices').children;
  // Batch geometry reads before any style writes to avoid forced layout per voice.
  const geometry=Array.from(buttons,button=>{const canvas=button.querySelector('.meter-trail');return {canvas,...canvasSize(canvas)};});
  const shared=$('rain-shared-meter'),sharedArea=unifiedRain?canvasSize(shared):null,sharedEntries=unifiedRain?[]:null;
  for(let voice=0;voice<buttons.length;voice++){
    const button=buttons[voice], chord=tab==='macro'&&macroRainNotes.length>0;
    const note=chord?macroRainNotes.find(n=>n.lane===voice):null;
    const slot=chord?(note?.slot??-1):visualAuditionSlot(voice);
    const sample=slot>=0?auditionMeters[slot]:chord?null:meterFrame?.voices[voice];
    const muted=!chord&&slot<SEQUENCE_AUDITIONS&&voiceMuted(voice);
    const audible=!muted&&sample?.duty>0&&(sample.volume??255)>0;
    const pitch=sample?.pitch??0;
    const [low,high]=meterScales[unifiedRain?0:voice]??[0,255];
    const position=Math.max(0,Math.min(1,(pitch-low)/(high-low||1)));
    const history=slot>=0?auditionTrails[slot]:!chord&&currentFrame?frames:[];
    drawMeterTrail(geometry[voice],voice,history,slot<0,low,high,muted);
    setStyle(button,'--pitch-position',(position*100)+'%');
    const inView=!fixedPitchView(rainPitchView)||(pitch>=low&&pitch<=high);
    const opacity=audible&&inView?rainfallOpacity(sample.volume,sample.duty,rainfallMode):0,color=rainVisualColor(voice,sample);
    setStyle(button,'--brightness',opacity);
    setStyle(button,'--note-color',color);
    if(sharedEntries)sharedEntries.push({geometry:geometry[voice],position,color,opacity});
    setStyle(button,'--volume-level',(audible?(sample.volume??255)/255*100:0)+'%');
    setClass(button,'meter-idle',!audible);
    const detail=audible?pitchLabel(pitch)+' · duty '+sample.duty+'/255 · volume '+(sample.volume??255)+'/255':!chord&&voiceMuted(voice)?'Muted':'Idle';
    const label=chord?'Preview voice '+(voice+1)+(note?' · '+pitchLabel(note.base):' · Idle')+' · '+detail:(voiceMuted(voice)?'Unmute':'Mute')+' Voice '+(voice+1)+' · '+detail+' · Shift-click to select';
    setAttr(button,'aria-label',label);
    const visible=shown?.voices[voice];
    setValue(button,'title',chord?label:(voiceMuted(voice)?'Unmute':'Mute')+' voice · '+(visible?VOICES[voice]+' · '+macroId(visible.macro)+' · macro step '+stepNumber(visible.step)+' · duty '+visible.duty+' · volume '+(visible.volume??255):VOICES[voice]));
  }
  if(sharedEntries)drawSharedMeter(shared,sharedArea,sharedEntries);
}
const voiceTitle = voice => mixOf(project, voice).name || 'Voice ' + (voice + 1);
function syncRainAxisMode(){
  setValue($('rain-axis-voices'),'hidden',unifiedRain);
  setValue($('rain-shared-meter'),'hidden',!unifiedRain);
  // In separate mode the axis title is the keyboard control.
  rainTitleNodes.forEach(button=>setValue(button,'tabIndex',unifiedRain?0:-1));
}
function setVoiceHeads() {
  const target = $('rain-voices'),count=rainVoiceCount(),labels=Array.from({length:count},(_,i)=>VOICES[i]??'Preview voice '+(i+1)),chord=tab==='macro'&&macroRainNotes.length>0;
  setClass(target,'unified-meters',unifiedRain);
  if (target.children.length!==count) {
    target.innerHTML = labels.map((role,v)=>`<button class="rain-voice" data-voice="${v}" style="${voiceStyle(v)}"><span data-short="V${v+1}">Voice ${v+1}</span><i class="pitch-meter" aria-hidden="true"><canvas class="meter-trail" aria-hidden="true"></canvas><b></b></i></button>`).join('');
  }
  [...target.children].forEach((button,v)=>{
    button.setAttribute('aria-pressed',String(rainMuted(v)));
    button.setAttribute('aria-label',chord?'Preview voice '+(v+1):(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' rainfall');
    button.dataset.selected=String(v===selectedVoice);
    button.classList.toggle('voice-muted',rainMuted(v));
    button.disabled=chord;
  });
  rainTitleNodes=Array.from(target.children);
  const axis=$('rain-axis-voices');
  syncRainAxisMode();
  if(axis.children.length!==count)axis.innerHTML=labels.map((_,v)=>
    '<button type="button" class="rain-axis-voice" data-voice="'+v+'" style="'+voiceStyle(v)+'"><span class="voice-label-full">Voice '+(v+1)+'</span><span class="voice-label-short" aria-hidden="true">V'+(v+1)+'</span></button>').join('');
  rainAxisNodes=Array.from(axis.children);
  rainAxisNodes.forEach((button,v)=>{
    setAttr(button,'aria-pressed',rainMuted(v));
    setAttr(button,'aria-label',chord?'Preview voice '+(v+1):(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' rainfall');
    setAttr(button,'data-selected',v===selectedVoice);
    setClass(button,'voice-muted',rainMuted(v));
    setValue(button,'disabled',chord);
    setValue(button,'title',chord?'Independent preview voice '+(v+1):'Click to mute/unmute · Shift-click to select Voice '+(v+1));
  });

  if(chord)rainAxisNodes.forEach((button,v)=>setText(button.firstElementChild,'Voice '+(v+1)));
  // Names from the mixer
  if(!chord){for(const [v,button] of rainTitleNodes.entries()){setText(button.firstElementChild,voiceTitle(v));}rainAxisNodes.forEach((button,v)=>setText(button.firstElementChild,voiceTitle(v)));}
  sequenceTitleNodes=Array.from($('tracker').querySelectorAll('[data-header-voice]'));
  sequenceTitleNodes.forEach(button=>{
    const v=Number(button.dataset.headerVoice);
    button.setAttribute('aria-pressed',String(voiceMuted(v)));
    button.setAttribute('aria-label',(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' sequence');
    button.closest('.voice-head').dataset.selected = String(v === selectedVoice);
    button.classList.toggle('voice-muted',voiceMuted(v));
    setText(button.firstElementChild,voiceTitle(v));
    button.title=(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+(mixOf(project,v).name?' · '+mixOf(project,v).name:'');
  });
  syncLaneTags();syncSlotVoices();
}
function refreshMixer() {
  syncVoiceGains();
  setVoiceHeads();
  updateScopeControls();
  if (mixerOpen) mixer.show();
  requestScope();
  requestPlot();
}
function toggleVoiceMute(voice) {
  const state = muteVoice(mutedVoices,soloState,voice);
  mutedVoices.splice(0,mutedVoices.length,...state.mutes);
  soloState=state.solo;
  refreshMixer();
}
function toggleVoiceSolo(voice) {
  soloState=soloVoice(soloState,voice);
  refreshMixer();
}
const scopeClicks=scopeGestures(toggleVoiceMute,toggleVoiceSolo);
function updateScopeControls() {
  document.querySelectorAll('#scope-traces [data-scope-voice], #scope-registers [data-scope-voice]').forEach(el=>{
    const voice=Number(el.dataset.scopeVoice), isMute=voiceMuted(voice), isSolo=soloState?.voice===voice;
    setAttr(el,'data-muted',isMute);setAttr(el,'data-solo',isSolo);
    const surface=el.querySelector('.scope-surface')??el;
    setAttr(surface,'aria-pressed',isMute);
    setAttr(surface,'aria-label',(isMute?'Unmute':'Mute')+' Voice '+(voice+1)+(isSolo?' (solo)':'')+'; double-click or Shift+Enter to solo/unsolo');
    setValue(surface,'title','Click to mute/unmute · Double-click to solo/unsolo Voice '+(voice+1));
    for(const [type,on] of [['mute',isMute],['solo',isSolo]]){
      const btn=el.querySelector('[data-scope-action="'+type+'"]');if(!btn)continue;
      setAttr(btn,'aria-pressed',on);
      const label=(type==='mute'?(on?'Unmute':'Mute'):(on?'Unsolo':'Solo'))+' Voice '+(voice+1);
      setAttr(btn,'aria-label',label);setValue(btn,'title',label);
    }
  });
}

function simulate(pattern, length) {
  const state = newClock(pattern.rows[0].length);
  const speed = playbackSpeed(), tempo=playbackTempo();
  // The macro editor is a compact step grid, not an engine-tick grid.
  // Its live keyboard audition and Sequence Rainfall use the real divider.
  const previewMacros=tab==='macro'?project.macros.map(m=>({...m,rate:1})):project.macros;
  const frames=[], starts=[];
  for(let row=0;row<length;row++) {
    starts.push(frames.length);
    const first=advance(state,pattern,previewMacros,speed,null,tempo);
    frames.push(first);
    for(let j=1;j<first.rowFrames;j++) frames.push(advance(state,pattern,previewMacros,speed,null,tempo));
  }
  starts.push(frames.length);
  return {frames,starts};
}


let macroPreviewZoom=10, macroPreviewSelection=null;
let macroPreviewRequest=0, macroPreviewGeometry=null, macroHeadsSignature=null, macroRainLastStepSignature='';
function requestMacroPreview(){
  if(tab==='macro'&&!macroPreviewRequest)macroPreviewRequest=requestAnimationFrame(drawMacroPreview);
}
function drawMacroPreview(){
  macroPreviewRequest=0;if(tab!=='macro')return;
  const canvas=$('macro-preview-canvas'),stage=$('macro-preview-scroll'),inner=$('macro-preview-inner');
  const preview=macroPitchPreview(currentMacro()),{range,values,count,loopstart,loopend,releaseloop}=preview;
  const stepW=macroPreviewZoom,width=count*stepW;
  if(inner.style.width!==width+'px')inner.style.width=width+'px';
  const selectionKey=macroIndex+':'+selected+':'+macroPreviewZoom;
  if(macroPreviewSelection!==selectionKey){
    macroPreviewSelection=selectionKey;const x=selected*stepW;
    if(x<stage.scrollLeft)stage.scrollLeft=x;
    else if(x+stepW>stage.scrollLeft+stage.clientWidth)stage.scrollLeft=x+stepW-stage.clientWidth;
  }
  // Long macros can be >1 million CSS px at high zoom. Only a viewport-sized
  // canvas is allocated; the parent retains the logical scroll extent.
  const origin=stage.scrollLeft,w=Math.min(width,stage.clientWidth),h=inner.clientHeight;
  if(!w||!h)return;
  for(const layer of [canvas,$('macro-preview-heads')]){
    layer.style.width=w+'px';layer.style.left=origin+'px';
  }
  const dpr=window.devicePixelRatio||1,rw=Math.round(w*dpr),rh=Math.round(h*dpr);
  if(canvas.width!==rw||canvas.height!==rh){canvas.width=rw;canvas.height=rh;}
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  setText($('macro-preview-range'),'±'+range+' · '+count+' steps');
  setAttr(canvas,'aria-label','Macro pitch preview; '+count+' steps, centered zero, range ±'+range+' pitch bytes');
  ctx.fillStyle='#1b2430';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#273443';ctx.fillRect(Math.max(0,loopstart*stepW-origin),0,Math.max(0,width-Math.max(origin,loopstart*stepW)),h);
  if(releaseloop!==null){const from=Math.max(0,loopend*stepW-origin);ctx.fillStyle='#3a2f26';ctx.fillRect(from,0,Math.max(0,w-from),h);}
  const first=Math.max(0,Math.floor(origin/stepW)),end=Math.min(count,Math.ceil((origin+w)/stepW)+1);
  ctx.fillStyle='#252f3e';for(let i=Math.floor(first/16)*16;i<end;i+=16)ctx.fillRect(i*stepW-origin,0,1,h);
  for(let step=first;step<end;step++){
    const {value,relative}=values[step],r=macroPitchRect(value,range,stepW,h,0,1);
    ctx.fillStyle=relative?'#bd9bfa':'#9bdf9a';ctx.fillRect(step*stepW-origin+.2,r.y,Math.max(.7,stepW-.4),r.height);
  }
  ctx.fillStyle='#f8b86a';ctx.fillRect(0,h/2-.5,w,1);
  for(const [at,color] of [[loopstart,'#d2dbea'],[releaseloop??0,'#d9a05a']]){const loopX=at*stepW-origin;if(!(at>0&&loopX>=0&&loopX<w))continue;ctx.strokeStyle=color;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(loopX+.5,0);ctx.lineTo(loopX+.5,h);ctx.stroke();ctx.setLineDash([]);}
  const selectedX=selected*stepW-origin;
  if(selected>=0&&selected<count&&selectedX+stepW>=0&&selectedX<w){ctx.strokeStyle='#e2e8f0';ctx.lineWidth=1;ctx.strokeRect(selectedX+.5,.5,Math.max(1,stepW-1),h-1);}
  macroPreviewGeometry={w,h,dpr,rw,rh,count,index:macroIndex,origin,stepW};
  drawMacroHeads(true);
}
function drawMacroHeads(force=false){
  const geom=macroPreviewGeometry;
  if(tab!=='macro'||!geom||geom.index!==macroIndex)return;
  const {w,h,dpr,rw,rh,count,origin,stepW}=geom;
  const heads=macroPlayheads(macroIndex,count,playing?currentFrame?.voices:null,auditionState,auditionMeters);
  const sig=heads.map(p=>p.kind[0]+p.slot+':'+p.step).join('|');
  if(!force&&sig===macroHeadsSignature)return;
  macroHeadsSignature=sig;
  const canvas=$('macro-preview-heads');if(canvas.width!==rw||canvas.height!==rh){canvas.width=rw;canvas.height=rh;}
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const grouped=new Map();
  for(const head of heads){if(!grouped.has(head.step))grouped.set(head.step,[]);grouped.get(head.step).push(head);}
  for(const [step,group] of grouped){
    const x=step*stepW-origin;if(x+stepW<0||x>=w)continue;
    ctx.fillStyle='rgba(236,248,255,.28)';ctx.fillRect(x,0,Math.max(1.5,stepW),h);
    // Multiple notes at the exact same step get separate colored ticks.
    const segment=h/group.length;
    group.forEach((head,i)=>{
      ctx.fillStyle=colors[(head.kind==='song'?head.slot:head.slot%16)%colors.length];
      ctx.fillRect(x,Math.min(h-1,i*segment+1),Math.max(2,stepW),Math.max(1,Math.min(5,segment-1)));
    });
  }
  setText($('macro-preview-active'),heads.length?heads.length+' active':'');
}
$('macro-preview-canvas').addEventListener('click',e=>{
  if(tab!=='macro')return;
  const step=Math.floor(($('macro-preview-scroll').scrollLeft+e.offsetX)/macroPreviewZoom);
  const row=Math.max(0,Math.min(macroEnd(currentMacro())-1,step));
  if(macroEdit)focusMacroCell(row,macroField);else{selectRow(row,undefined,true);$('piano-audition')?.focus({preventScroll:true});}
});
for(const [id,mul] of [['macro-preview-minus',.8],['macro-preview-plus',1.25]]){
  $(id).addEventListener('click',()=>{
    macroPreviewZoom=Math.max(2,Math.min(80,Math.round(macroPreviewZoom*mul)));
    setText($('macro-preview-zoom'),macroPreviewZoom+' px');
    $('macro-preview-minus').disabled=macroPreviewZoom===2;
    $('macro-preview-plus').disabled=macroPreviewZoom===80;
    requestMacroPreview();
  });
}
new ResizeObserver(requestMacroPreview).observe($('macro-preview-scroll'));
$('macro-preview-scroll').addEventListener('scroll',requestMacroPreview,{passive:true});

function refreshPlot() {
  requestMacroPreview();
  invalidateRainTiles();
  const pattern = playbackPattern();
  const comparing = compareIndex === null ? null : playbackPattern(compareIndex);
  const length = tab === 'sequence'
    ? Math.max(pattern.rows.length, comparing?.rows.length ?? 0)
    : Math.max(macroEnd(currentMacro()), compareIndex === null ? 0 : macroEnd(project.macros[compareIndex]));
  // Preview uses one edit pass so even rows beyond a sequence's enabled loop remain inspectable.
  const editPass = sequence => tab === 'sequence' ? {...sequence, loop: false} : sequence;
  const p=simulate(editPass(pattern),length), c=comparing ? simulate(editPass(comparing),length) : {frames:[],starts:[]};
  preview=p.frames;previewRowStarts=p.starts;
  comparePreview=c.frames;compareRowStarts=c.starts;
  previewRanges = pitchRanges([preview, comparePreview],[],rainVoiceCount());
  requestPlot();
}

function maxChartStart() {
  if(scaledRows()){const scale=tableScale();return Math.max(0,Math.ceil(scale.at(scale.y(rowCount())-(canvasSize($('rainfall')).height-chartAxis)+stepHeight)));}
  return Math.max(0, rowCount() - visibleRows() + 1);
}

function requestPlot() {
  if (!chartRequest) chartRequest = requestAnimationFrame(() => {
    // Read the clock in the frame that draws it. Waiting for the 6 ms timer to
    // request a frame left about a third of the frames showing an old tick.
    if(playing)runClock();
    chartRequest = 0;
    if(transportPaintPending){
      transportPaintPending=false;
      followSongPattern(); updatePlayingRow(); updateTransportReadout();
    }
    drawChart();
  });
}

// During follow-mode, move the mounted spreadsheet rows and the cached
// Rainfall strip together using the real engine row phase. The physical
// scrollbar still advances only once per row; no CSS timer can drift from
// the music clock. A fractional visual offset is never used as an edit index.
function updateGridVisualOffset() {
  shiftGridRows();
  updatePlayLine();
}
// The white line: where inside the playing row the current engine frame is. While the table follows, it stays
// in place and the rows pass under it.
function updatePlayLine() {
  const line=$('grid-play-line'), frame=currentFrame;
  const row=tab!=='sequence'||frame?.row==null||songMode()&&frame.patternIndex!==patternIndex||gridResting()?null:frame.row;
  let y=-1;
  if(row!==null&&row<rowCount()){
    const {top,head}=playingPlace(row), fraction=frame.rowFrames>0?frame.frameInRow/frame.rowFrames:0;
    y=followingRow()?top:top+tableScale().height(gridSpanStart()+activeGridIndex(row))*fraction;
    y=y<0||y>=gridViewportHeight?-1:y+head;
  }
  updateFrameInfo(row);
  setValue(line,'hidden',y<0);
  if(y>=0)setValue(line.style,'transform','translate3d(0px, '+y+'px, 0px)');
}
// Beside the voice scopes: the same in numbers, or how long the selected row lasts.
function updateFrameInfo(row) {
  if(tab!=='sequence'||offscreen.has(voiceScopePanel))return;
  const [,count,time]=$('frame-info').children, plays=row!==null&&currentFrame.rowFrames>0;
  const slot=viewSlot(), at=plays?row:selected;
  const frames=plays?currentFrame.rowFrames:liveFrames(project.patterns[patternIndex],(slot>=0?slotGroove(project,slot):null)??projectGroove(project),at)*150/project.tempo;
  const seconds=frames/engineHz(project), total=Number(frames.toFixed(1));
  setText(count,(plays?currentFrame.frameInRow+1:'–')+'/\u200b'+total);
  setText(time,seconds<10?Math.round(seconds*1000)+' ms':seconds.toFixed(1)+' s');
  setAttr($('frame-info'),'title','Row '+stepNumber(at)+' lasts '+total+' steps, '+(seconds*1000).toFixed(1)+' ms. Four such rows per beat: '+(15/seconds).toFixed(1)+' BPM');
}
function playingPlace(row) {
  // Between row changes the marker is stationary. Geometry is invalidated
  // by scroll/resize, rebuilding the grid, and the follow-mode centering code.
  if(!markerGeometry||markerGeometry.row!==row)markerGeometry={row,top:gridMarkerTop(row),head:$('tracker').tHead?.offsetHeight??0};
  return markerGeometry;
}
function shiftGridRows() {
  gridVisualOffset = followingRow() && currentFrame?.rowFrames > 0
    ? chartScale(true).height(plotRow(currentFrame)) * currentFrame.frameInRow / currentFrame.rowFrames : 0;
  const body=$('tracker-rows');
  if(body){
    if(gridResting())return;
    const transform=gridVisualOffset?'translate3d(0px, '+(-gridVisualOffset)+'px, 0px)':'';
    // CSSOM normalizes fractional precision: cache the input string instead
    // of assigning the style over and over on repeated paints of one tick.
    if(body!==gridVisualBody||appliedGridVisualOffset!==gridVisualOffset){
      gridVisualBody=body;appliedGridVisualOffset=gridVisualOffset;
      body.style.transform=transform;
    }
  }
}

function liveWindow() {
  const centered = followingRow();
  let start = Math.max(0, plotRow(currentFrame) - Math.floor(visibleRows() / 3));
  let offset = 0, localBase = null, localEnd = null;
  const scaled = scaledRows(), scale = chartScale(true), viewHeight = canvasSize($('rainfall')).height - chartAxis;
  if (scaled && !centered) start = Math.max(0, Math.floor(scale.at(scale.y(plotRow(currentFrame)) - viewHeight / 3)));
  if (centered) {
    const markerTop=playingPlace(currentFrame.row).top-gridVisualOffset;
    const preceding = Math.ceil(markerTop / stepHeight);
    start = plotRow(currentFrame) - preceding;
    offset = preceding * stepHeight - markerTop;
    if (scaled) {
      const top = scale.y(plotRow(currentFrame)) - markerTop;
      start = Math.floor(scale.at(top) + 1e-6);
      offset = top - scale.y(start);
    }
    // A song's timeline is absolute, while the sequence sheet is pattern-local.
    // Keep the portions beyond this pattern blank, just like the centered sheet.
    if(!gridSongWindow){
      localBase=plotRow(currentFrame)-currentFrame.row;
      localEnd=localBase+rowCount();
    }
  }
  const end = scaled ? Math.ceil(scale.at(scale.y(start) + offset + viewHeight)) + 1 : start + visibleRows() + 2;
  return {start,offset,localBase,localEnd,end};
}

function liveTileSource(first,last,localBase,localEnd){
  const inRange=frame=>plotRow(frame)>=first&&plotRow(frame)<last&&
    (localBase===null||(plotRow(frame)>=localBase&&plotRow(frame)<localEnd));
  const view=frames.filter(inRange),compareView=compareFrames.filter(inRange);
  // Simulate forward from the transport's actual macro state, never a fresh
  // clock per tile or pattern. Background audio and held macros remain exact.
  const futureClock=copyClock(clock),futureCompare=copyClock(compareClock);
  const futureEnd=localEnd===null?last:Math.min(last,localEnd);
  while(futureClock.sequenceIndex<futureEnd){
    const frame=advancePlayback(futureClock);
    if(inRange(frame))view.push(frame);
    const other=advanceComparison(futureCompare);
    if(other&&inRange(other))compareView.push(other);
  }
  return {view,compareView};
}
function previewTileSource(first,last){
  const slice=(source,starts)=>source.slice(starts[Math.max(0,Math.min(first,starts.length-1))]??0,starts[Math.max(0,Math.min(last,starts.length-1))]??0);
  return {view:slice(preview,previewRowStarts),compareView:slice(comparePreview,compareRowStarts)};
}
function acquireRainWindow(live,start,end,localBase,localEnd){
  const continuous=live&&songMode();
  const boundsKey=JSON.stringify([live,tab,localBase,localEnd,continuous?'song':transportPatternIndex,transportCompareIndex]);
  if(boundsKey!==rainBoundsKey){rainFrames.clear();rainBoundsKey=boundsKey;rainVisibleCache=null;}
  // A buffered audio tick may be newer than our forecast. Detect any mismatch
  // (normally edits already invalidate via refreshPlot()) without painting.
  if(live){
    rainFrames.accept(frames.at(-1),plotRow);
    rainFrames.accept(compareFrames.at(-1),plotRow,true);
  }
  const starts=rainTileStarts(start,end);
  const tiles=rainFrames.acquire(starts,(first,last)=>live?liveTileSource(first,last,localBase,localEnd):previewTileSource(first,last),plotRow);
  // Only form the visible row list / scales for a changed window, not every
  // macro tick. Tile identity changes on seeks, edits and prediction mismatch.
  const cache=rainVisibleCache;
  if(cache&&cache.start===start&&cache.end===end&&tiles.length===cache.tiles.length&&tiles.every((tile,i)=>tile===cache.tiles[i]))return cache;
  const view=[],compareView=[];
  for(const tile of tiles){
    for(const frame of tile.view)if(plotRow(frame)>=start&&plotRow(frame)<end)view.push(frame);
    for(const frame of tile.compareView)if(plotRow(frame)>=start&&plotRow(frame)<end)compareView.push(frame);
  }
  const sameTiles=cache&&tiles.length===cache.tiles.length&&tiles.every((tile,i)=>tile===cache.tiles[i])&&cache.unified===unifiedRain;
  const scales=fixedPitchScales(rainPitchView,unifiedRain,rainVoiceCount())??(continuous?(sameTiles?cache.scales:pitchScales(tiles.flatMap(t=>t.view),tiles.flatMap(t=>t.compareView),[])):pitchScales(view,compareView));
  return rainVisibleCache={start,end,tiles,view,compareView,unified:unifiedRain,scales};
}

function pitchScales(view, compareView,initial=previewRanges) {
  const ranges=pitchRanges([view,compareView],initial,rainVoiceCount());
  return (unifiedRain?[unifiedPitchRange(ranges)]:ranges).map(([low, high]) => {
    if (high < low) return [0, 255];
    const padding = Math.max(7, (32 - (high - low)) / 2);
    return [low - padding, high + padding];
  });
}

function paintRainGrid(context,tile,options){
  const {width,lane,laneCount,live,localBase,localEnd,scale}=options;
  const rows=RAIN_TILE_ROWS,start=tile.start,view=tile.view,origin=scale.y(start),height=scale.y(start+rows)-origin;
  const rowAt=tick=>scale.y(tick)-origin;
  // Match the original dark lane/grid background and note shading.
  context.fillStyle='#13171e';context.fillRect(0,0,width,height);
  for (let v = 0; v < laneCount; v++) {
    if (v % 2 === 0) {
      context.fillStyle = '#171c25';
      context.fillRect(chartGutter + lane * v, 0, lane, height);
    }
    for (let q = 0; q < 4; q++) {
      const x = Math.round(chartGutter + lane * (v + q / 4)) + .5;
      context.strokeStyle = q === 0 ? '#354050' : '#252d3a';
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
  }
  context.font = '12px "SFMono-Regular", Consolas, monospace';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  const rowFrames=new Map();
  if(live&&songMode())for(const frame of view)if(!rowFrames.has(plotRow(frame)))rowFrames.set(plotRow(frame),frame);
  for (let i = 0; i < rows; i++) {
    const tick = start + i;
    const y = Math.round(rowAt(tick)) + .5;
    const songFrame = live && songMode() ? rowFrames.get(tick) : null;
    if (localBase !== null && (tick < localBase || tick >= localEnd)) continue;
    const localRow = localBase !== null ? tick - localBase : songFrame?.row ?? tick;
    const patternBoundary = songFrame?.row === 0 && songFrame.patternIndex != null;
    const strong = patternBoundary || localRow % 4 === 0;
    {
      context.strokeStyle = patternBoundary ? '#8cc5ad' : strong ? '#354050' : '#252d3a';
      context.beginPath();
      context.moveTo(strong ? 0 : chartGutter, y);
      context.lineTo(width, y);
      context.stroke();
    }
    if (strong) {
      context.fillStyle = patternBoundary ? '#8cc5ad' : '#a5b0c3';
      context.fillText(patternBoundary ? patternId(songFrame.patternIndex) : stepNumber(localRow), chartGutter - 8, y + Math.min(stepHeight, 4 * scale.height(tick)) / 2);
    }
  }

}

// Cache vertical geometry, shades, and gradients once per logical tile and
// visual style. Project both pitch center and semitone width through the
// same affine axis, whether painting directly or using cached tiles.
function paintRainNotes(context,tile,{lane,laneIndex,laneCount,projection,styleKey}){
  tile.glyphCache??=new Map();
  let cached=tile.glyphCache.get(laneIndex);
  if(!cached||cached.styleKey!==styleKey||cached.context!==context){
    const items=[];
    const collect=(source,isComparison)=>{
      for(let voice=0;voice<rainVoiceCount();voice++){
        if(laneCount!==1&&voice!==laneIndex)continue;
        const laneOpacity=rainMuted(voice)?.18:1;
        for(const run of rainNoteRuns(source,voice,tile.start,stepHeight,tab==='sequence',rainPitchView==='piano'?PIANO_PITCH_RANGE:null,scaledRows()?rainRowScale:null)){
          const {sample,y}=run;
          const h=Math.max(1,run.height);
          const alpha=laneOpacity*rainfallOpacity(sample.volume,sample.duty,rainfallMode);
          const color=rainVisualColor(voice,sample);
          let fade=null;
          if(!isComparison){
            fade=context.createLinearGradient(0,y,0,y+h);
            const [top,bottom]=rainfallShade(color);
            fade.addColorStop(0,top);fade.addColorStop(1,bottom);
          }
          items.push({pitch:sample.pitch,y,h,alpha,color,fade,isComparison,trigger:sample.trigger,laneOpacity});
        }
      }
    };
    collect(tile.view,false);collect(tile.compareView,true);
    cached={styleKey,context,items};tile.glyphCache.set(laneIndex,cached);
  }
  const bodyExtent=rainGlyphExtent(projection),attackExtent=rainGlyphExtent(projection,true);
  const radius={x:0,y:0};
  for(const g of cached.items){
    const extent=g.trigger&&!g.isComparison?attackExtent:bodyExtent;
    const x=rainGlyphCenter(projection,g.pitch),left=x-extent,right=x+extent;
    if(right<0||left>lane)continue;
    context.globalAlpha=g.alpha;
    if(g.isComparison){
      // Draw the outline inside the semitone width. Horizontal thickness
      // is proportional to pitch and vertical dashes to time, so it scales
      // identically under the cached camera and the direct raster path.
      const color=rainfallMode==='default'?'#d2dcecaa':g.color;
      const side=extent*.18,cap=Math.min(1,g.h/2),segment=extent*.8;
      context.lineWidth=side;context.strokeStyle=color;context.fillStyle=color;
      if(rainfallMode==='default')context.globalAlpha=g.laneOpacity;
      context.setLineDash([2,2]);context.beginPath();
      for(const edge of [left+side/2,right-side/2]){
        context.moveTo(edge,g.y);context.lineTo(edge,g.y+g.h);
      }
      context.stroke();context.setLineDash([]);
      context.fillRect(left,g.y,segment,cap);context.fillRect(right-segment,g.y,segment,cap);
      context.fillRect(left,g.y+g.h-cap,segment,cap);context.fillRect(right-segment,g.y+g.h-cap,segment,cap);
    }else{
      context.fillStyle=g.fade;
      context.beginPath();
      radius.x=extent*.4;radius.y=Math.min(2,g.h/2);
      context.roundRect(left,g.y,extent*2,g.h+.5,radius);
      context.fill();
      if(g.trigger){
        if(rainfallMode==='default')context.globalAlpha=g.laneOpacity;
        context.fillStyle=g.color;
        const inset=extent*.25;
        context.fillRect(left+inset,g.y,extent*2-2*inset,Math.min(1.5,g.h));
      }
    }
  }
  context.globalAlpha=1;
}

function drawRainAxis(context,width,height,dpr,lane,laneCount,scales){
  const canvas=$('rainfall');
  const pixelWidth=Math.round(width*dpr),pixelHeight=Math.round(height*dpr);
  const axisKey=JSON.stringify([width,height,dpr,laneCount,unifiedRain,scales.map(([low,high])=>[Math.max(MIN_EFFECTIVE_PITCH,Math.floor(low)),Math.min(MAX_EFFECTIVE_PITCH,Math.ceil(high))])]);
  if(axisKey===rainAxisKey&&canvas.width===pixelWidth&&canvas.height===pixelHeight)return;
  rainAxisKey=axisKey;
  if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
  if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
  context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,height);
  context.fillStyle = '#202631';
  context.fillRect(0, 0, width, chartAxis);
  context.textBaseline = 'middle';
  context.font = '600 12px "SFMono-Regular", Consolas, monospace';
  context.fillStyle = '#d2d9e5';
  context.textAlign = 'center';
  for (let v = 0; v < laneCount; v++) {
    const left = chartGutter + lane * v;
    context.fillStyle = '#354050';
    context.fillRect(Math.round(left), 0, 1, chartAxis);
    context.textAlign = 'center';
    context.fillStyle = '#d2d9e5';

    const [low, high] = scales[v];
    context.font = '12px "SFMono-Regular", Consolas, monospace';
    context.fillStyle = '#a5b0c3';
    context.textAlign = 'left';
    const lowText=pitchLabel(Math.max(MIN_EFFECTIVE_PITCH, Math.floor(low))), highText=pitchLabel(Math.min(MAX_EFFECTIVE_PITCH, Math.ceil(high)));
    // Narrow lanes: leave out the fine steps (+1 to +3) rather than print one label over the other.
    const crowded=context.measureText(lowText+' '+highText).width>lane-14, shown=text=>crowded?text.replace(/\+\d+$/,''):text;
    context.fillText(shown(lowText), left + 7, 40);
    context.textAlign = 'right';
    context.fillText(shown(highText), left + lane - 7, 40);
    if(unifiedRain){
      context.textAlign='center';
      const available=lane-14-2*Math.max(context.measureText(shown(lowText)).width,context.measureText(shown(highText)).width)-8;
      const label='Shared pitch axis';
      if(available>=context.measureText(label).width)context.fillText(label,left+lane/2,40);
      else if(available>=context.measureText('Shared axis').width)context.fillText('Shared axis',left+lane/2,40);
    }
  }
  context.fillStyle = '#354050';
  context.fillRect(chartGutter, 30, width - chartGutter, 1);
  context.fillRect(0, chartAxis - 1, width, 1);
}

function displayRainPitch(tiles,{width,dpr,lane,laneCount,scales,top,styleKey,capacity}){
  // Only a change in lane count needs new strips. Ordinary responsive
  // resizing updates existing clips and reuses their canvas elements.
  if(laneCount!==rainPitchLayout){
    for(const entry of rainPitchLanes)entry.motion.dispose();
    const root=$('rain-pitch-lanes');root.replaceChildren();
    rainPitchLanes=Array.from({length:laneCount},()=>{
      const clip=document.createElement('div'),strip=document.createElement('div'),track=document.createElement('div');
      clip.className='rain-pitch-clip';strip.className='rain-pitch-strip';track.className='rain-pitch-track';
      // The empty strip supplies the existing eased WAAPI timeline. The visible
      // tile track can be its sibling for direct raster or its child for cached scaling.
      clip.append(strip,track);root.append(clip);
      return {clip,strip,track,motion:new RainPitchMotion(strip),pool:new RainCanvasTiles(track),laneWidth:null,fast:false};
    });
    rainPitchLayout=laneCount;
  }
  let animating=false;
  const visualScales=rainPitchLanes.map((entry,laneIndex)=>{
    const {clip,strip,track,motion,pool}=entry,scale=scales[laneIndex];
    if(entry.laneWidth!==lane){clip.style.left=(chartGutter+laneIndex*lane)+'px';clip.style.width=lane+'px';entry.laneWidth=lane;}
    const fast=rainPitchView==='smooth-fast';
    // With pitch-relative glyph geometry, the compositor scales each
    // note to exactly the same musical width as direct rasterization.
    if(entry.fast!==fast){
      (fast?strip:clip).append(track);entry.fast=fast;
    }
    motion.update(scale,lane,!pitchMotionEnabled(rainPitchView,reducePitchMotion.matches));
    const moving=motion.active();animating||=moving;
    const current=motion.sample()??motion.to;
    const tileStyle=styleKey+(fast?':fast':fixedPitchView(rainPitchView)?':'+rainPitchView:':raster');
    const paint=(context,tile,projection)=>paintRainNotes(context,tile,{lane,laneIndex,laneCount,projection,styleKey:tileStyle});
    const options={width:lane,dpr,tileHeight:RAIN_TILE_ROWS*stepHeight,stepHeight,top,styleKey:tileStyle,capacity,...rainPlace};
    if(fast){
      // Include overscan pitches in every new tile's source coordinate
      // space; otherwise a later pan could reveal clipped note pixels.
      const basis=tile=>{
        const ranges=tile.pitchRanges??=pitchRanges([tile.view,tile.compareView],[],rainVoiceCount());
        const [low,high]=laneCount===1?(ranges.some(([lo,hi])=>hi>=lo)?unifiedPitchRange(ranges):[Infinity,-Infinity]):ranges[laneIndex];
        return pitchProjection(high>=low?[Math.min(scale[0],low-7),Math.max(scale[1],high+7)]:scale,lane);
      };
      // The wrapper animates one affine transform per lane. Existing
      // tile pixels and child transforms stay unchanged even after settle.
      pool.display(tiles,{...options,projection:{target:motion.reference,basis,settled:false}},paint);
    }else{
      // Accurate mode rasterizes at the actual camera for crisp edges.
      pool.display(tiles,{...options,rasterProjection:current},paint);
    }
    return fixedPitchView(rainPitchView)?scale:projectionRange(current);
  });
  if(animating)requestPlot();
  return visualScales;
}

function liveMacroRainHeads(){
  if(tab!=='macro'||!macroRainNotes.length)return [];
  const result=[];
  for(const note of macroRainNotes){
    const sample=auditionMeters[note.slot];
    if(auditionState[note.slot]?.macro===macroIndex&&sample?.macro===macroIndex&&sample.step>=0&&sample.step<rowCount())
      result.push({lane:note.lane,step:sample.step,pitch:sample.pitch});
  }
  return result;
}
function drawMacroRainHeads(heads,start,offset,scales,lane,height){
  const root=$('macro-rain-heads');
  setValue(root,'hidden',!heads.length);
  if(!heads.length)return;
  // Fixed pool: a dot follows each note, independent of the primary row marker.
  if(!root.children.length){
    for(let v=0;v<MAX_VOICES;v++){const dot=document.createElement('i');dot.style.background=colors[v];root.append(dot);}
  }
  for(let v=0;v<root.children.length;v++){
    const dot=root.children[v],head=heads.find(h=>h.lane===v);
    const y=head?(head.step-start)*stepHeight-offset+stepHeight/2:-1;
    const scale=scales[unifiedRain?0:v];
    if(!head||!scale||y<0||y>height-chartAxis||head.pitch<scale[0]||head.pitch>scale[1]){setValue(dot,'hidden',true);continue;}
    const x=chartGutter+(unifiedRain?0:v*lane)+rainGlyphCenter(pitchProjection(scale,lane),head.pitch);
    setValue(dot,'hidden',false);setStyle(dot,'transform','translate3d('+Math.round(x-4)+'px,'+Math.round(y-4)+'px,0)');
  }
}
let rainRowScale=PLAIN_ROWS, rainPlace={};            // of the chart being drawn
function drawChart(){
  requestScope();
  updateGridVisualOffset();
  if(offscreen.has(rainChart))return;
  const canvas=$('rainfall'),rect=canvasSize(canvas);
  if(!rect.width||!rect.height)return;
  const dpr=window.devicePixelRatio||1,width=rect.width,height=rect.height;
  const live=tab==='sequence'&&currentFrame!==null;
  const scaled=scaledRows(),scale=rainRowScale=chartScale(live);
  const staticRows=scaled?Math.ceil(scale.at(scale.y(chartStart)+chartOffset+height-chartAxis))-chartStart:Math.ceil((height-chartAxis+chartOffset)/stepHeight);
  const macroHeads=liveMacroRainHeads(),primary=macroHeads[0]?.step;
  const auditionStart=primary===undefined?chartStart:Math.max(0,primary-Math.floor(staticRows/3));
  const {start,offset,localBase,localEnd,end}=live?liveWindow():{
    start:auditionStart,offset:primary===undefined?chartOffset:0,localBase:null,localEnd:null,end:auditionStart+staticRows+1
  };
  const {tiles,view,compareView}=acquireRainWindow(live,start,end,localBase,localEnd);
  const laneCount=unifiedRain?1:rainVoiceCount(),lane=(width-chartGutter)/laneCount;
  // A fixed lane reference isolates each tile from pitch fit changes.
  // Only the camera transform moves horizontally during playback.
  const scales=fixedPitchScales(rainPitchView,unifiedRain,rainVoiceCount())??(rainVisibleCache.unified===unifiedRain&&rainVisibleCache.scales?rainVisibleCache.scales:live&&songMode()?pitchScales(tiles.flatMap(t=>t.view),tiles.flatMap(t=>t.compareView),[]):pitchScales(view,compareView));
  rainVisibleCache.unified=unifiedRain;rainVisibleCache.scales=scales;
  const topY=scale.y(start)+offset;                    // the first visible pixel, on the scale
  chartGeometry={start,offset,lane,live,view,unified:unifiedRain,scale,topY};
  const top=start+offset/stepHeight;
  const capacity=scaled?tiles.length+2:Math.ceil((height-chartAxis)/stepHeight/RAIN_TILE_ROWS)+2;
  const styleKey=JSON.stringify([width,dpr,laneCount,live,songMode(),localBase,localEnd,scaled&&[timeRows,rowZoom],decimalSteps]);
  rainPlace=scaled?{scale,scaleTop:topY}:{};
  rainCanvasTiles??=new RainCanvasTiles($('rain-tile-track'));
  rainCanvasTiles.display(tiles,{width,dpr,tileHeight:RAIN_TILE_ROWS*stepHeight,stepHeight,top,styleKey,capacity,...rainPlace},(context,tile)=>paintRainGrid(context,tile,{width,lane,laneCount,live,localBase,localEnd,scale}));
  const traceStyleKey=JSON.stringify([styleKey,rainfallMode,macroRainIdle(),Array.from({length:rainVoiceCount()},(_,voice)=>rainMuted(voice))]);
  const visualScales=displayRainPitch(tiles,{width,dpr,lane,laneCount,scales,top,styleKey:traceStyleKey,capacity});
  const clipHeight=height-chartAxis;
  const dimBefore=$('rain-dim-before'),dimAfter=$('rain-dim-after');
  const focused=live&&gridSongWindow;
  setValue(dimBefore,'hidden',!focused);setValue(dimAfter,'hidden',!focused);
  if(focused){
    const top=Math.max(0,Math.min(clipHeight,scale.y(focused.activeBase)-topY));
    const bottom=Math.max(0,Math.min(clipHeight,scale.y(focused.activeEnd)-topY));
    setStyle(dimBefore,'transform','scaleY('+(clipHeight>0?(top/clipHeight).toFixed(6):0)+')');
    setStyle(dimAfter,'transform','scaleY('+(clipHeight>0?((clipHeight-bottom)/clipHeight).toFixed(6):0)+')');
  }
  drawRainAxis(canvas.getContext('2d'),width,height,dpr,lane,laneCount,visualScales);
  const marker=live?plotRow(currentFrame):primary??selected;
  const markerEl=$('rain-marker');
  setValue(markerEl,'hidden',marker<start||scale.y(marker)-topY>=height-chartAxis);
  if(!markerEl.hidden){
    setValue(markerEl.style,'transform','translate3d(0px, '+(scale.y(marker)-topY)+'px, 0px)');
    setStyle(markerEl,'height',scaled?scale.height(marker)+'px':'');
    setText(markerEl.firstElementChild,live&&songMode()&&currentFrame.row!=null?stepNumber(currentFrame.row):stepNumber(marker));
  }
  const line=$('rain-play-line'), lineAt=live&&tab==='sequence'&&currentFrame.rowFrames>0?scale.y(marker)+scale.height(marker)*currentFrame.frameInRow/currentFrame.rowFrames-topY:-1;
  setValue(line,'hidden',lineAt<0||lineAt>=height-chartAxis);
  if(!line.hidden)setValue(line.style,'transform','translate3d(0px, '+lineAt+'px, 0px)');
  drawMacroRainHeads(macroHeads,start,offset,visualScales,lane,height);
  const active=source=>source.some(frame=>frame.voices.some(sample=>sample?.duty&&sample.volume!==0));
  if(rainVisibleCache.hasActive===undefined)rainVisibleCache.hasActive=active(view)||active(compareView);
  setValue($('chart-empty'),'hidden',rainVisibleCache.hasActive);
  const shown = live ? currentFrame : preview[previewRowStarts[selected]];
  meterFrame = currentFrame ?? shown;
  meterScales = visualScales;
  setClass($('rain-voices'),'unified-meters',unifiedRain);
  updateVoiceMeters(shown);
  setValue($('legend-key'),'className','duty-key '+(macroRainIdle()?'macro-mode-key':rainfallMode==='default'?(compareIndex!==null?'compare':''):rainfallMode==='voice'?'sat-key':rainfallMode==='macro'?'macro-key':'hue-key'));
  const mapping = macroRainIdle()?'ABS green · REL purple':rainfallMode === 'default' ? 'Brightness = duty' : (rainfallMode === 'voice' ? 'Voice = color · Duty = saturation' : rainfallMode==='macro'?'Macro index = hue':'Duty = hue') + ' · Volume = opacity';
  setText($('legend-text'),mapping+(compareIndex!==null?' · Outline = comparison':''));
  setText($('rain-position'),primary!==undefined?'Keyboard audition · '+macroHeads.length+' voice'+(macroHeads.length===1?'':'s')+' · step '+stepNumber(primary):live
    ? tab === 'macro' ? 'Macro step ' + stepNumber(chartCursor(shown) ?? 0) : (songMode() && shown.patternIndex != null ? patternId(shown.patternIndex) + ' · ' : '') + 'Tick ' + digits(shown.tick, 4)
    : (tab === 'macro' ? 'Macro' : 'Sequence') + ' preview · ' + stepNumber(start) + '–' + stepNumber(start + Math.max(0, (view.length ? plotRow(view.at(-1)) - start : 0))));
}
function followSongPattern() {
  if(!songMode()||currentFrame?.patternIndex==null)return;
  const changed=currentFrame.patternIndex!==patternIndex;
  const occurrenceChanged=followMode&&currentFrame.row!=null&&
    gridSongWindow?.activeBase!==currentFrame.sequenceIndex-currentFrame.row;
  if(!changed&&!occurrenceChanged)return;
  const oldPattern=patternIndex;
  patternIndex=currentFrame.patternIndex;
  selectedOrderIndex=currentFrame.orderIndex;
  clearBlock();
  compareIndex=null;
  selected=Math.min(followMode?currentFrame.row??0:selected,rowCount()-1);
  chartStart=0;chartOffset=0;
  if(!followMode){
    renderControls();renderGrid();renderRainControls();updateButtons();refreshPlot();return;
  }
  // Keep selector options, order strip, macro controls, listeners and existing
  // visible neighbors. Only update the selected occurrence and pattern bounds.
  if(changed){
    const entry=currentPattern();
    setValue($('bank'),'value',String(patternIndex));
    syncSlotLabels();
    for(const [id,value] of [['length',entry.rows.length],['loopstart',entry.loopstart],['loopend',entry.loopend]])setValue($(id),'value',String(value));
    setAttr($('loop'),'aria-pressed',entry.loop);syncBoundSteppers();
    if($('order-pattern'))setValue($('order-pattern'),'value',String(patternIndex));
    // Compare excludes the focused pattern; swap just the missing option.
    const compare=$('compare');
    if(compare){
      const oldMissing=compare.querySelector('option[value="'+oldPattern+'"]');
      if(!oldMissing&&oldPattern!==patternIndex){
        const option=new Option(project.patterns[oldPattern].name,String(oldPattern));
        const before=[...compare.options].find(o=>o.value!==''&&Number(o.value)>oldPattern);
        compare.insertBefore(option,before??null);
      }
      compare.querySelector('option[value="'+patternIndex+'"]')?.remove();
      setValue(compare,'value','');
    }
    renderEditorFooter();
  }
  renderGrid(false);
  updateButtons();
  // Preview-only state is refreshed separately when returning to a stopped
  // editor; live Rainfall uses the carried song clock and keeps its tile cache.
  if(followingRow())centerFollowRow(currentFrame.row);
}

let restedRow = null;
function updatePlayingRow(follow = true) {
  if (tab === 'macro') {
    if(lastPlayingRow!==null)playingRow(lastPlayingRow)?.classList.remove('playing');
    lastPlayingRow = null; if($('grid-scroll').classList.contains('follow-active'))setFollowPadding(false); return;
  }
  const row = songMode() && currentFrame?.patternIndex !== patternIndex ? null : chartCursor(currentFrame) ?? null;
  if (gridResting() && followingRow()) { restedRow = row; return; }
  if (restedRow !== null) {
    // Back in view, paused or stopped: the cursor belongs where playback got to.
    const reached = restedRow;
    restedRow = null;
    if (reached < rowCount()) {
      missedScroll = offscreen.has(gridPanel);
      centerFollowRow(reached);
    }
  }
  const changed = lastPlayingRow !== row;
  if (changed) {
    playingRow(lastPlayingRow)?.classList.remove('playing');
    playingRow(row)?.classList.add('playing');
    lastPlayingRow = row;
    for(const node of gridRows.values()){
      const parts=gridRowParts.get(node);
      markPlayingMerges(parts,node.dataset.row!==undefined?row:null);
    }
  }
  const active = followingRow();
  const paddingChanged = $('grid-scroll').classList.contains('follow-active') !== Boolean(active) ? setFollowPadding(active) : false;
  if (follow && active && (changed || paddingChanged || selected !== row)) centerFollowRow(row);

}

function updateTransport() {
  $('play').innerHTML = icon(playing ? 'pause' : 'play') + '<span>' + (playing ? 'Pause' : currentFrame ? 'Resume' : 'Play') + '</span>';
  $('step').disabled = playing;
  setValue($('engine-hz'),'value',String(engineHz(project)));
  if ($('speed-value')) {
  if(document.activeElement!==$('speed-value'))setValue($('speed-value'),'value',projectGroove(project).join(' '));
  const groove=projectGroove(project), average=groove.reduce((sum,frames)=>sum+Math.max(1,frames*150/project.tempo),0)/groove.length;
  $('speed-value').title=average.toFixed(2)+' steps/row · '+(engineHz(project)/average).toFixed(2)+' rows/s at '+engineHz(project)+' Hz';
  $('speed-minus').disabled = groove.some(v=>v<=1);
  $('speed-plus').disabled = groove.some(v=>v>=MAX_FRAMES_PER_ROW);
  }
  updateTransportReadout();
}

const quickBar = createQuickBar({document, onPlay: () => togglePlay(), onPlace: id => {if (id === 'rain' && mixerOpen) setTab('sequence');}});
function updateQuickBar() {
  const index = playing || currentFrame ? transportPatternIndex : patternIndex;
  quickBar.update({playing, playLabel: playing ? 'Pause' : currentFrame ? 'Resume' : 'Play', playIcon: icon(playing ? 'pause' : 'play'),
    text: patternId(index) + ' · ' + (project.patterns[index]?.name ?? ''), tableLabel: mixerOpen ? 'Mixer' : tab === 'macro' ? 'Steps' : 'Notes', ...(mixerOpen ? {tableTarget: 'mixer'} : {})});
}

function updateTransportReadout() {
  requestScope();
  updateQuickBar();
  if (playing && offscreen.has(transportPanel)) { updateSongPosition(); return; }
  const row = currentFrame?.row;
  setText($('seq-step'),row == null ? stepNumber(0).replace(/0/g, '-') : stepNumber(row));
  setText($('tick'),digits(currentFrame?.tick ?? 0, 4));
  updateSongPosition();
  updateSeekReadout();
  setClass($('status-dot'),'active',playing);
  setText($('play-status'),playing
    ? currentFrame?.row === null ? 'Macro tail' : 'Playing'
    : currentFrame ? 'Paused' : 'Stopped');
}

function syncVoiceGains(smooth = false) {
  if (!audioContext) return;
  const now = audioContext.currentTime;
  voiceBuses.forEach((bus, voice) => {
    bus.gain.cancelScheduledValues(now);
    const gain = voiceMuted(voice) ? 0 : Math.min(1,4/VOICES.length) * mixGain(project, voice);
    if (smooth) bus.gain.setTargetAtTime(gain, now, .01); else bus.gain.setValueAtTime(gain, now);
  });
}

function silence(immediate = false) {
  sequenceStream?.stop();
  sequenceStream = undefined;
  if (!audioContext) return;
  const now = audioContext.currentTime;
  for (const voice of audioVoices) {
    voice.gain.gain.cancelScheduledValues(now);
    if (immediate) voice.gain.gain.setValueAtTime(0, now);
    else voice.gain.gain.setTargetAtTime(0, now, .004);
  }
}

function audioFailed() {
  audioMuted = true;
  silence(true);
  stopAuditions();
  updateAudioButton();
  rebaseWallClock();
  note('Audio preview is unavailable in this browser.');
}

function enableAudio() {
  if (audioMuted) return;
  try {
    if (!audioContext) {
      audioContext = new AudioContext();
      // Analysers are pass-through nodes. Tap each post-mute voice, then sum
      // those same signals at the mix analyser before the original destination.
      mixAnalyser = audioContext.createAnalyser();
      mixAnalyser.fftSize = SCOPE_FFT;
      mixAnalyser.connect(audioContext.destination);
    }
    if(!sequenceDestination){
      voiceAnalysers = VOICES.map(() => {
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = SCOPE_FFT;
        analyser.connect(mixAnalyser);
        return analyser;
      });
      voiceBuses = VOICES.map((_, voice) => {
        const bus = audioContext.createGain();
        bus.connect(voiceAnalysers[voice]);
        return bus;
      });
      // Preview notes join only the final mix: they never replace or mute
      // any song voice nor change the song's analyser/register lanes.
      previewBus = audioContext.createGain();
      previewBus.gain.value = 0;
      previewGainLevel = 0;
      previewAnalyser = audioContext.createAnalyser();
      previewAnalyser.fftSize = SCOPE_FFT;
      previewBus.connect(previewAnalyser).connect(mixAnalyser);
      sequenceDestination = audioContext.createChannelSplitter(VOICES.length);
      voiceBuses.forEach((bus, voice) => sequenceDestination.connect(bus, voice));
      syncVoiceGains();
    }
    if (!previewUsesBuffer() && !audioVoices.length) {
      const makeVoice = destination => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        gain.gain.value = 0;
        oscillator.connect(gain).connect(destination);
        oscillator.start();
        return {oscillator, gain};
      };
      audioVoices = voiceBuses.map(makeVoice);
      auditionVoices = Array.from({length:AUDITION_COUNT}, (_, voice) => voice<SEQUENCE_AUDITIONS&&voice>=VOICES.length?null:makeVoice(auditionDestination(voice)));
    }
    audioContext.resume().catch(audioFailed);
  } catch {
    audioFailed();
  }
}

// Panned voices arrive as separate left and right channels. Each pair goes through the same mute and
// analyser as its voice. Only made once a song really pans something.
let sequenceStereo=null;
function stereoSequence(){
  if(!sequenceStereo){
    const count=VOICES.length;
    sequenceStereo=audioContext.createChannelSplitter(count*2);
    voiceBuses.forEach((bus,voice)=>{
      const pair=audioContext.createChannelMerger(2);
      sequenceStereo.connect(pair,voice,0);sequenceStereo.connect(pair,voice+count,1);
      pair.connect(bus);
    });
  }
  return sequenceStereo;
}

function disposeOscillators() {
  for (const {oscillator, gain} of [...audioVoices, ...auditionVoices].filter(Boolean)) {
    oscillator.stop();
    oscillator.disconnect();
    gain.disconnect();
  }
  audioVoices = [];
  auditionVoices = [];
}

function pulseWave(duty) {
  if (!waves.has(duty)) {
    const real = new Float32Array(33);
    const imag = new Float32Array(33);
    const phase = 2 * Math.PI * duty / 255;
    for (let i = 1; i < real.length; i++) {
      real[i] = Math.sin(i * phase) / (Math.PI * i);
      imag[i] = (1 - Math.cos(i * phase)) / (Math.PI * i);
    }
    waves.set(duty, audioContext.createPeriodicWave(real, imag, {disableNormalization: true}));
  }
  return waves.get(duty);
}

function soundVoice(sample, output) {
  if (!audioContext || !output) return;
  const now = audioContext.currentTime;
  const {oscillator, gain} = output;
  gain.gain.cancelScheduledValues(now);
  if (!audioMuted && sample?.duty && sample.duty < 255) {
    oscillator.setPeriodicWave(pulseWave(sample.duty));
    oscillator.frequency.setValueAtTime(32.7032 * 2 ** (sample.pitch / 48), now);
    gain.gain.setTargetAtTime(.12 * (sample.volume ?? 255) / 255, now, .002);
  } else gain.gain.setTargetAtTime(0, now, .003);
}
function soundFrame(frame) {
  if (!audioContext || audioMuted) return;
  for (let voice = 0; voice < VOICES.length; voice++) soundVoice(frame.voices[voice], audioVoices[voice]);
}
function requestScope() {
  if (!scopeRequest) scopeRequest = requestAnimationFrame(drawScope);
}

let scopeHandlersReady=false;
function prepareScopes() {
  $('scope-registers').innerHTML = VOICES.map((_, v) =>
    '<div class="scope-register scope-control" role="button" tabindex="0" data-scope-voice="' + v + '" data-voice="' + v + '" style="' + voiceStyle(v) + '">' +
    '<div class="register-line register-heading"><span data-register="pitch">---</span><span class="register-voice-label">V' + (v+1) + '</span><span data-register="macro">---</span></div>' +
    '<div class="register-line"><span data-register="step">S–</span><span data-register="duty">D–</span><span data-register="volume">V–</span></div></div>').join('');
  $('scope-traces').innerHTML = VOICES.map((_, v) =>
    '<div class="scope-trace scope-control" role="group" aria-label="Voice ' + (v+1) + ' controls" data-scope-voice="' + v + '" style="' + voiceStyle(v) + '">' +
    '<div class="scope-voice-header"><span class="scope-voice-label">V' + (v+1) + '</span><span class="scope-ms"><button type="button" class="scope-mini scope-mute" data-scope-action="mute">M</button><button type="button" class="scope-mini scope-solo" data-scope-action="solo">S</button></span></div>' +
    '<button type="button" class="scope-surface"><canvas id="voice-scope-' + v + '" role="img" aria-label="Voice ' + (v+1) + ' waveform" title="Actual voice audio · centered rising edge · 20 ms"></canvas></button></div>').join('');
  scopeTitleNodes=Array.from($('scope-traces').children);
  scopeRegisterNodes=Array.from($('scope-registers').children);
  if(!scopeHandlersReady)for (const target of [$('scope-registers'),$('scope-traces')]) {
    target.addEventListener('click',e=>{
      const el=e.target.closest('[data-scope-voice]');if(!el)return;
      const voice=Number(el.dataset.scopeVoice), action=e.target.closest('[data-scope-action]');
      if(action){scopeClicks.cancel(voice);(action.dataset.scopeAction==='mute'?toggleVoiceMute:toggleVoiceSolo)(voice);return;}
      scopeClicks.click(voice,e.detail);
    });
    target.addEventListener('dblclick',e=>{
      const el=e.target.closest('[data-scope-voice]');if(el&&!e.target.closest('[data-scope-action]')){e.preventDefault();scopeClicks.double(Number(el.dataset.scopeVoice));}
    });
    target.addEventListener('keydown',e=>{
      const el=e.target.closest('[data-scope-voice]');
      if(!el||e.target.closest('[data-scope-action]')||!['Enter',' '].includes(e.key)||e.repeat)return;
      e.preventDefault();e.stopPropagation();
      if(e.shiftKey)scopeClicks.double(Number(el.dataset.scopeVoice));
      else scopeClicks.click(Number(el.dataset.scopeVoice),0);
    });
  }
  scopeHandlersReady=true;
  updateScopeControls();
}

function updateScopeRegisters() {
  scopeRegisterNodes.forEach((card, voice) => {
    const slot = visualAuditionSlot(voice);
    const sample = slot >= 0 ? auditionMeters[slot] : (tab==='macro'&&!playing&&macroRainNotes.length?null:meterFrame?.voices[voice]);
    const muted = (slot < SEQUENCE_AUDITIONS && voiceMuted(voice)) || audioMuted;
    const value = (field, label) => {
      const node = card.querySelector('[data-register="' + field + '"]');
      if (node.textContent !== label) node.textContent = label;
    };
    value('pitch', sample?.pitch == null ? '---' : pitchLabel(sample.pitch));
    value('macro', sample?.macro == null ? '---' : macroId(sample.macro));
    value('step', sample?.step == null ? 'S–' : 'S' + stepNumber(sample.step));
    value('duty', sample?.duty == null ? 'D–' : (sample.noiseFreq ? 'N'+(sample.noiseFreq-1)+' ' : '')+'D' + sample.duty);
    value('volume', sample?.volume == null ? 'V–' : 'V' + sample.volume);
    setAttr(card,'data-muted',muted);
    setValue(card,'title','Click to mute/unmute · Double-click to solo/unsolo · Voice ' + (voice+1) + (muted ? ' (muted)' : '') + (sample
      ? ' · pitch ' + pitchLabel(sample.pitch) + ' (effective ' + sample.pitch + ') · macro ' + macroId(sample.macro) +
        ' · step ' + sample.step + ' · duty ' + sample.duty + '/255 · volume ' + (sample.volume ?? 255) + '/255' + (sample.pan === undefined ? '' : ' · pan ' + signed(sample.pan)) + (sample.fine ? ' · fine ' + signed(sample.fine) : '') + (sample.noiseFreq ? ' · LFSR '+noiseFrequency(sample.noiseFreq).toFixed(1)+' Hz' : '') : ' · idle'));
  });
}

// Draw actual Web Audio samples. Place a rising zero-crossing at the
// midpoint for each single-voice scope, so the signal is phase-centered.
function plotScope(canvas, analyser, color, mixed, live, label) {
  const rate = audioContext?.sampleRate || 48000;
  // The window, and what the search for a zero-crossing looks back over. 4096 samples hold the default.
  const search = Math.round(rate * .032);
  let size = SCOPE_FFT;
  while (size < 32768 && size < rate * scopeWindow / 1000 + search + 2) size *= 2;
  const count = Math.min(size, Math.max(2, Math.round(rate * scopeWindow / 1000)));
  let start = size - count;
  if (scopeBuffer.length !== size) scopeBuffer = new Float32Array(size);
  if (live && analyser) {
    if (analyser.fftSize !== size) analyser.fftSize = size;
    analyser.getFloatTimeDomainData(scopeBuffer);
    if (!mixed) {
      const half = Math.floor(count / 2), center = start + half;
      const first = Math.max(half + 1, center - search);
      for (let i = center; i >= first; i--) {
        if (scopeBuffer[i - 1] <= 0 && scopeBuffer[i] > 0) { start = i - half; break; }
      }
    }
  } else scopeBuffer.fill(0);
  let peak = 0;
  for (let i = start; i < start + count; i++) peak = Math.max(peak, Math.abs(scopeBuffer[i]));
  const state = audioMuted ? 'muted' : peak > .0001 ? 'active' : 'idle';
  const aria = label + ' · ' + scopeWindow + ' ms · ' + state;
  if (canvas.getAttribute('aria-label') !== aria) canvas.setAttribute('aria-label', aria);
  const area=canvasSize(canvas);
  if (area.width <= 0 || area.height <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(area.width * dpr), h = Math.round(area.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {canvas.width = w; canvas.height = h;}
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeStyle = '#27313e';
  ctx.beginPath();
  for (let x = 1; x < 4; x++) {ctx.moveTo(w*x/4,0);ctx.lineTo(w*x/4,h);}
  for (let y = 1; y < 4; y++) {ctx.moveTo(0,h*y/4);ctx.lineTo(w,h*y/4);}
  ctx.stroke();
  const amplitude = Math.max(mixed ? .12 : .055, peak * 1.13);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3 * dpr;
  ctx.beginPath();
  const level = value => h/2 - Math.max(1, h/2 - 2*dpr) * value / amplitude;
  if (count <= 2 * w) for (let i = 0; i < count; i++) {
    const x = 1 + (w - 2) * i / (count - 1), y = level(scopeBuffer[start+i]);
    if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  } else for (let x = 0, i = 0; x < w - 2; x++) {        // many samples per pixel: their lowest and highest
    let low = Infinity, high = -Infinity;
    for (const end = Math.max(i + 1, Math.round(count * (x + 1) / (w - 2))); i < end && i < count; i++) {
      const value = scopeBuffer[start+i]; if (value < low) low = value; if (value > high) high = value;
    }
    if (low > high) break;
    if (x) ctx.lineTo(x + 1, level(low)); else ctx.moveTo(1, level(low));
    ctx.lineTo(x + 1, level(high));
  }
  ctx.stroke();
}

// The same buttons stand beside the mix and beside the voices.
function syncScopeZoom() {
  const at = SCOPE_WINDOWS.indexOf(scopeWindow);
  document.querySelectorAll('[data-scope-zoom]').forEach(button => {
    const step = Number(button.dataset.scopeZoom);
    if (step) {button.disabled = !SCOPE_WINDOWS[at + step]; return;}
    setText(button, scopeWindow === SCOPE_DEFAULT ? scopeWindow + ' ms' : '↺' + scopeWindow + 'ms');
    setClass(button, 'changed', scopeWindow !== SCOPE_DEFAULT);
  });
}
document.querySelectorAll('[data-scope-zoom]').forEach(button => button.addEventListener('click', () => {
  const step = Number(button.dataset.scopeZoom);
  scopeWindow = step ? SCOPE_WINDOWS[SCOPE_WINDOWS.indexOf(scopeWindow) + step] ?? scopeWindow : SCOPE_DEFAULT;
  try { browserStorage?.setItem('tracker-scope-window', String(scopeWindow)); } catch {}
  syncScopeZoom(); requestScope();
}));
syncScopeZoom();
$('rain-steps').addEventListener('click', toggleStepBase);

function updateVoiceTitleGlow(live) {
  // No layout reads, no node creation; cached title nodes and unchanged style values are reused.
  for (let voice=0;voice<VOICES.length;voice++) {
    const slot=visualAuditionSlot(voice);
    const sample=slot>=0?auditionMeters[slot]:playing?currentFrame?.voices[voice]:null;
    const muted=audioMuted || (slot<SEQUENCE_AUDITIONS && voiceMuted(voice));
    const level=voiceTitleGlow(sample,live,muted)+'%';
    const head=sequenceTitleNodes[voice],scope=scopeTitleNodes[voice],rain=rainTitleNodes[voice],axis=rainAxisNodes[voice],register=scopeRegisterNodes[voice];
    if(head)setStyle(head,'--voice-glow',level);
    if(tab==='sequence'&&scope&&!offscreen.has(voiceScopePanel))setStyle(scope,'--voice-glow',level);
    if(!offscreen.has(rainPanel)) {
      if(rain)setStyle(rain,'--voice-glow',level);
      if(axis)setStyle(axis,'--voice-glow',level);
      if(register)setStyle(register,'--voice-glow',level);
    }
  }
}
function drawScope() {
  scopeRequest = 0;
  const mix = $('scope-mix'), traces = $('scope-traces');
  if (!mix || !traces) return;
  const live = !audioMuted && audioContext?.state === 'running'
    && (playing || auditionState.some(Boolean));
  updateVoiceTitleGlow(live);
  if(tab==='macro'){
    if(!offscreen.has(voiceScopePanel))drawMacroHeads();
    if(!offscreen.has(rainPanel)){
      const sig=liveMacroRainHeads().map(h=>h.lane+':'+h.step+':'+h.pitch).join('|');
      if(sig!==macroRainLastStepSignature){macroRainLastStepSignature=sig;requestPlot();}
    }
  }
  if(!offscreen.has(rainPanel)){
    updateScopeRegisters();
    plotScope($('audio-scope'), mixAnalyser, '#d2e2ed', true, live, 'Summed audio waveform');
  }
  if(tab==='sequence'&&!offscreen.has(voiceScopePanel))for (let voice = 0; voice < VOICES.length; voice++) {
    const preview = visualAuditionSlot(voice) >= SEQUENCE_AUDITIONS;
    plotScope($('voice-scope-' + voice), preview ? previewAnalyser : voiceAnalysers[voice], colors[voice], preview, live,
      preview ? 'Preview chord waveform' : 'Voice ' + (voice+1) + ' waveform');
  }
  if (live) requestScope();
}

function auditionDestination(voice) {
  return voice < SEQUENCE_AUDITIONS ? voiceBuses[voice] : previewBus;
}

function updatePreviewGain() {
  if (!previewBus || !audioContext) return;
  const notes = auditionState.slice(SEQUENCE_AUDITIONS).filter(Boolean).length;
  // Reserve headroom for the independent song voices; only the
  // audition mix changes level when a larger keyboard chord is played.
  const level = notes ? Math.min(.85, 3 / notes) : 0;
  if (level !== previewGainLevel) {
    previewGainLevel = level;
    previewBus.gain.setTargetAtTime(level, audioContext.currentTime, .003);
  }
}

function syncMacroRainPreview(){
  // Audio ticks almost never change the set of keys; compare it without
  // allocating a new array, map, or string until a key actually enters/leaves.
  if(tab==='macro'){
    let cursor=0,changed=false;
    for(let slot=SEQUENCE_AUDITIONS;slot<auditionState.length;slot++){
      const state=auditionState[slot];if(!state)continue;
      const old=macroRainNotes[cursor++];
      if(!old||old.slot!==slot||old.base!==state.base||old.key!==state.key)changed=true;
    }
    if(!changed&&cursor===macroRainNotes.length)return;
  }else if(!macroRainNotes.length)return;
  const next=tab==='macro'?macroRainLanes(auditionState,SEQUENCE_AUDITIONS,selectedVoice,macroRainNotes):[];
  macroRainNotes=next;macroRainExtent=next.reduce((n,p)=>Math.max(n,p.lane+1),0);
  if(tab==='macro'){updateRainWidth();setVoiceHeads();refreshPlot();}
}
function updateAuditionStatus() {
  syncMacroRainPreview();
  updatePreviewGain();
  requestScope();
  updateVoiceMeters();
  const status = $('audition-state');
  if (!status) return;
  const live = auditionState.flatMap((v,i) => v ? [
    (v.phase === 'release' ? 'Release' : 'Held') + (i < SEQUENCE_AUDITIONS ? ' V' + (i+1) : ' ' + pitchLabel(v.base)) + ' · ' + macroId(v.macro)
  ] : []);
  status.textContent = live.slice(0,4).join(' / ') + (live.length > 4 ? ' / +' + (live.length-4) : '') || 'Ready';
  status.dataset.phase = auditionState.some(v => v?.phase === 'held') ? 'held' : auditionState.some(Boolean) ? 'release' : 'idle';
}
function stepAudition(voice) {
  const sample = auditionSample(auditionState, voice, project.macros);
  recordAuditionMeter(voice, sample);
  soundVoice(sample, auditionVoices[voice]);
}

function replaceAuditionBuffer(voice) {
  auditionStreams[voice]?.stop();
  auditionStreams[voice] = null;
  auditionAhead[voice] = auditionState[voice] && {...auditionState[voice]};
  if (auditionAhead[voice]) {
    auditionStreams[voice] = new BufferedStream(audioContext, auditionDestination(voice), 1,
      {stereo:auditionDestination(voice),lookahead:.12,timingHz:engineHz(project),chunkFrames:Math.max(1,Math.round(engineHz(project)*.05)),lead:.012});
  }
}

function pumpAuditionBuffer(voice) {
  const stream = auditionStreams[voice];
  if (!stream) return;
  stream.pump(() => {
    if (!auditionAhead[voice]) return null;
    const sample = auditionSample(auditionAhead, voice, project.macros);
    return {samples: [sample], state: auditionAhead[voice] && {...auditionAhead[voice]}};
  }, entry => {
    auditionState[voice] = entry.state && {...entry.state};
    recordAuditionMeter(voice, entry.samples[0]);
  });
  if (!auditionState[voice] && !stream.queue.length) {
    stream.stop();
    auditionStreams[voice] = null;
  }
}

function runAuditions() {
  if (previewUsesBuffer()) {
    try {
      for (let voice = 0; voice < AUDITION_COUNT; voice++) pumpAuditionBuffer(voice);
    } catch {
      audioFailed();
      return;
    }
  } else {
    const now = performance.now();
    for (let voice = 0; voice < AUDITION_COUNT; voice++) {
      let count = 0;
      while (auditionState[voice] && now >= auditionDue[voice] && count++ < 32) {
        stepAudition(voice);
        auditionDue[voice] += period();
      }
      // Avoid queuing an unbounded catch-up burst after a stalled background tab.
      if (count >= 32 && auditionDue[voice] <= now) auditionDue[voice] = now + period();
    }
  }
  updateAuditionStatus();
  if (!auditionState.some(Boolean)) {
    clearInterval(auditionTimer);
    auditionTimer = undefined;
  }
}

function beginMacroAudition(key, pitch) {
  const slot = auditionSlot(auditionState, key, SEQUENCE_AUDITIONS);
  if (slot >= 0) beginAudition(key, slot, pitch);
}

function beginAudition(key, voice, pitch) {
  if (audioMuted) return;
  enableAudio();
  if (audioMuted || !audioContext) return;
  if (!auditionPress(auditionState, key, voice, pitch, macroIndex, project.macros)) return;
  auditionTrails[voice].length = 0;
  if (previewUsesBuffer()) {
    replaceAuditionBuffer(voice);
    runAuditions();
  } else {
    stepAudition(voice);
    auditionDue[voice] = performance.now() + period();
  }
  if (!auditionTimer && auditionState.some(Boolean)) auditionTimer = setInterval(runAuditions, 6);
  updateAuditionStatus();
}

function endAudition(key) {
  for (const voice of auditionRelease(auditionState, key, project.macros, engineHz(project))) {
    if (previewUsesBuffer()) replaceAuditionBuffer(voice);
    else {
      stepAudition(voice);
      auditionDue[voice] = performance.now() + period();
    }
  }
  if (previewUsesBuffer() && auditionTimer) runAuditions();
  updateAuditionStatus();
}

function stopAuditions() {
  touchPiano?.clear(false);
  clearInterval(auditionTimer);
  auditionTimer = undefined;
  auditionTrails.forEach(trail => { trail.length = 0; });
  auditionStop(auditionState);
  auditionStop(auditionAhead);
  auditionStreams.forEach((stream, voice) => {
    stream?.stop();
    auditionStreams[voice] = null;
  });
  if (audioContext) {
    const now = audioContext.currentTime;
    for (const v of auditionVoices.filter(Boolean)) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(0, now);
    }
  }
  updateAuditionStatus();
}

function recordFrame(frame, compared) {
  currentFrame = frame;
  appendFrameHistory(frames,frame);
  if(compared)appendFrameHistory(compareFrames,compared);
  if(mixerOpen)mixer.wake();
}

function tickOnce() {
  const frame = advancePlayback(clock);
  const compared = advanceComparison(compareClock);
  recordFrame(frame, compared);
}

function produceSequenceFrame() {
  const frame = advancePlayback(renderClock);
  const compared = advanceComparison(renderCompareClock);
  return {samples: panned(frame.voices, project), frame, compared, clock: copyClock(renderClock), compareClock: copyClock(renderCompareClock)};
}

function acceptSequenceFrame(entry) {
  clock = copyClock(entry.clock);
  compareClock = copyClock(entry.compareClock);
  recordFrame(entry.frame, entry.compared);
}

const audioCushion = new AudioCushion(matchMedia('(pointer: coarse)').matches);

function pumpSequenceBuffer() {
  if (!sequenceStream) {
    sequenceStream = new BufferedStream(audioContext, sequenceDestination, VOICES.length, {stereo:stereoSequence, timingHz:engineHz(project)});
    renderClock = copyClock(clock);
    renderCompareClock = copyClock(compareClock);
  }
  sequenceStream.lookahead = audioCushion.lookahead(sequenceStream, backgroundAudio);
  return sequenceStream.pump(produceSequenceFrame, acceptSequenceFrame);
}

function trimSequenceBuffer() {
  if (!sequenceStream) return;
  const retained = sequenceStream.truncate(acceptSequenceFrame);
  renderClock = copyClock(retained ? retained.clock : clock);
  renderCompareClock = copyClock(retained ? retained.compareClock : compareClock);
  updatePlayingRow();
  updateTransportReadout();
  requestPlot();
}

function rebaseWallClock() {
  playOrigin = performance.now();
  playOriginTick = clock.tick;
}

function runClock() {
  if (!playing) return;
  if (sequenceUsesBuffer() && !audioMuted && audioContext) {
    try {
      if (!pumpSequenceBuffer()) return;
    } catch {
      audioFailed();
      return;
    }
  } else {
    const target = playOriginTick + Math.floor((performance.now() - playOrigin) / period());
    if (target < clock.tick) return;
    while (clock.tick <= target) tickOnce();
    if (!sequenceUsesBuffer() && audioMode === 'oscillator') soundFrame(currentFrame);
  }
  if (!document.hidden) {
    transportPaintPending=true;
    requestPlot();
  }
}

function seekTimeline() {
  const index = playing || currentFrame ? transportPatternIndex : patternIndex;
  if (!timelineCache || timelineCache.index !== index) {
    timelineCache = {index, ...transportTimeline(project, index)};
  }
  return timelineCache;
}

const formatSongTime = (tick,precision=0) => formatTickTime(tick,engineHz(project),precision);
function updateSeekReadout() {
  const slider = $('seek-position'), output = $('seek-time');
  if (!slider || !output) return;
  const timeline = seekTimeline();
  setValue(slider,'max',String(Math.max(0,timeline.rows.length-1)));
  const found = currentFrame?.row == null ? 0 : (transportSongMode()
    ? timeline.starts[currentFrame.orderIndex] + currentFrame.row : currentFrame.row);
  const index = Math.max(0, Math.min(slider.max, found || 0));
  if (!seekDragging) setValue(slider,'value',String(index));
  const dest = timeline.rows[Number(slider.value)];
  const duration=timeline.ticks/engineHz(project), precision=duration<1?3:duration<10?1:0;
  setText(output,formatSongTime((dest?.tick ?? 0) + (!seekDragging ? currentFrame?.frameInRow ?? 0 : 0),precision) + ' / ' + formatSongTime(timeline.ticks,precision));
  notesPanel?.follow(notesTime());
  setAttr(slider,'aria-valuetext',output.textContent + (dest ? ' · ' + patternId(dest.patternIndex) + ' row ' + stepNumber(dest.row) : ''));
}

function resumeTransport() {
  enableAudio();
  playing = true;
  rebaseWallClock();
  runClock();
  timer = setInterval(runClock, 6);
  updateTransport();
}

// "into" is how far inside the row to land, from 0 (its first frame) to 1.
function skipInto(clock,step,into) {
  if(!(into>0))return;
  const {rowFrames}=step(copyClock(clock));
  for(let i=Math.min(rowFrames-1,Math.floor(into*rowFrames));i>0;i--)step(clock);
}
function seekToOrderRow(orderIndex, row, resume = playing, into = 0) {
  if (!inRange(orderIndex,0,project.songOrder.length-1)) return;
  const targetIndex = project.songOrder[orderIndex];
  row = Math.max(0, Math.min(row, songPatternEnd(project.patterns[targetIndex]) - 1));
  resetTransport(false);
  selectedOrderIndex = orderIndex;
  patternIndex = targetIndex;
  transportPatternIndex = targetIndex;
  transportCompareIndex = null;
  if (tab === 'sequence') selected = row;
  clock = clockAtSongRow(project, projectGroove(project), orderIndex, row);
  skipInto(clock,advancePlayback,into);
  if(tab==='sequence'&&followMode)frames=seekHistory(project,orderIndex,row,clock);
  currentFrame = advancePlayback(copyClock(clock));
  if (tab === 'sequence') {
    chartStart = row;
    chartOffset = 0;
    render(); keepRowVisible(row);
  } else updateTransport();
  if (resume) resumeTransport();
}
function seekToPatternRow(row, resume = playing, into = 0) {
  resetTransport(false);
  transportPatternIndex = patternIndex;
  transportCompareIndex = tab === 'sequence' ? compareIndex : null;
  if (tab === 'sequence') selected = row;
  clock = clockAtRow(project.patterns[transportPatternIndex],project.macros,projectGroove(project),row,project.tempo);
  if(transportCompareIndex!==null)compareClock=clockAtRow(project.patterns[transportCompareIndex],project.macros,projectGroove(project),row,project.tempo);
  skipInto(clock,advancePlayback,into);
  if(transportCompareIndex!==null)skipInto(compareClock,advanceComparison,into);
  currentFrame = advancePlayback(copyClock(clock));
  if (tab === 'sequence') { chartStart = row; chartOffset=0; render(); keepRowVisible(row); }
  else updateTransport();
  if (resume) resumeTransport();
}
function jumpTransport(direction) {
  const resume = playing;
  // If the audio clock is running, use its most recently audible occurrence.
  if (resume) runClock();
  const destination = transportJump(project, direction, currentFrame ? transportPatternIndex : patternIndex,
    selectedSongOrderIndex(), currentFrame);
  if (transportSongMode()) {
    seekToOrderRow(destination.orderIndex,destination.row,resume);
    revealOrderCell(destination.orderIndex);
  } else {
    patternIndex = destination.patternIndex;
    seekToPatternRow(destination.row,resume);
    revealOrderCell(selectedSongOrderIndex());
  }
}

function startAtCursor(row, fromCursor = true) {
  if (transportSongMode()) {
    const index = fromCursor && tab === 'sequence' ? selectedSongOrderIndex() : 0;
    if (index < 0) return note('This pattern is not in the song order. Use Pattern mode to play it.');
    seekToOrderRow(index, fromCursor && tab === 'sequence' ? row : 0, true);
  } else seekToPatternRow(fromCursor && tab === 'sequence' ? row : 0, true);
}

function togglePlay() {
  if (playing) {
    runClock();
    playing = false;
    clearInterval(timer);
    silence();
  } else if (!currentFrame) {
    startAtCursor(tab === 'sequence' ? selected : 0, tab === 'sequence');
    return;
  } else resumeTransport();
  updateTransport();
}

function resetTransport(draw = true) {
  invalidateRainTiles();
  clearInterval(timer);
  playing = false;
  stopAuditions();
  silence(true);
  clock = newClock(VOICES.length);
  compareClock = newClock(VOICES.length);
  frames = [];
  compareFrames = [];
  currentFrame = null;
  transportPatternIndex = patternIndex;
  transportCompareIndex = tab === 'sequence' ? compareIndex : null;
  timelineCache = null;rowScales.clear();
  updatePlayingRow(false);
  updateTransport();
  if(draw){refreshPlot();syncChartScroll();}
}

function updateAudioModeButton() {
  const forced=engineHz(project)>60 || noiseModeActive, buffered=previewUsesBuffer();
  $('audio-mode').textContent = buffered ? 'Buffer' : 'Oscillator';
  $('audio-mode').setAttribute('aria-pressed', buffered);
  $('audio-mode').disabled=forced;
  $('audio-mode').setAttribute('aria-label', 'Buffered PCM audio');
  $('audio-mode').title = forced ? (noiseModeActive ? 'Buffered PCM required for LFSR noise gating.' : 'Buffered PCM required above 60 Hz for sample-accurate macro timing.') : buffered
    ? 'Buffered PCM, prepared ahead. Click to use oscillators.'
    : 'Oscillator audio. Click to use buffered PCM.';
}

function switchAudioMode() {
  if(engineHz(project)>60||noiseModeActive)return;
  if (playing) runClock();
  silence(true);
  stopAuditions();
  audioMode = audioMode === 'buffer' ? 'oscillator' : 'buffer';
  if (audioMode === 'buffer') disposeOscillators();
  try { localStorage.setItem('esp32-macro-tracker-audio', audioMode); } catch {}
  updateAudioModeButton();
  rebaseWallClock();
  if (playing) {
    enableAudio();
    runClock();
  }
}

function updateAudioButton() {
  const label = audioMuted ? 'Unmute audio preview' : 'Mute audio preview';
  $('audio').innerHTML = icon(audioMuted ? 'muted' : 'volume');
  $('audio').setAttribute('aria-label', label);
  $('audio').setAttribute('aria-pressed', audioMuted);
  $('audio').title = label;
}

function openDialog(title, html) {
  $('dialog').classList.remove('dashboard-dialog','catalog-dialog');
  $('dialog-title').textContent = title;
  $('dialog-content').innerHTML = html;
  if (!$('dialog').open) $('dialog').showModal();
}

function rename(title, current, apply) {
  openDialog(title, `<form id="rename-form"><label>Name<input id="rename-text" value="${escape(current)}" maxlength="80" required></label><button class="button play" type="submit">Apply</button></form>`);
  $('rename-text').select();
  $('rename-form').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('rename-text').value.trim();
    if (!name) return;
    $('dialog').close();
    apply(name);
  });
}

async function loadProject(incoming,{source='Imported project',key=null,exampleId=null,guard=()=>true}={}) {
  if(loadingProject)return false;
  if(notesPanel?.isEditing())throw new Error('Finish or cancel the song notes before opening another project.');
  const next=projectFromJSON(incoming);
  loadingProject=true;
  try {
    if(draftMeta.dirty){
      // Do not overwrite any unsaved working draft until its recovery copy
      // has been committed to browser storage.
      try{await projectLibrary.put(projectEntry('recovery',project,{id:'recovery:'+draftMeta.id+':'+draftMeta.time,source:draftMeta.source,time:draftMeta.time}),packProject(project));}
      catch{throw new Error('Could not preserve this draft. Save or export it before opening another project.');}
    }
    if(!guard())return false;
    if(notesPanel?.isEditing())throw new Error('Finish or cancel the song notes before opening another project.');
    resetTransport(false);
    draftMeta={id:libraryId(),source,time:new Date().toISOString(),dirty:false};
    update(()=>{
      project=next;orderClipboard=null;patternIndex=0;selectedOrderIndex=0;orderScrollLeft=0;macroIndex=0;
      compareIndex=null;tab='sequence';noteEdit=false;macroEdit=false;selected=0;chartStart=0;chartOffset=0;
      $('grid-scroll').scrollTop=0;
    });
    const id='recent:'+(key??libraryId());
    try{await projectLibrary.put(projectEntry('recent',project,{id,source,exampleId}),exampleId?null:packProject(project));}
    catch{note('Opened, but recent history could not be saved.');}
    return true;
  } finally {loadingProject=false;}
}

const projectDate = time=>{
  const date=new Date(time);
  return !time||Number.isNaN(date.getTime())?'Unknown date':new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Makassar'}).format(date)+' WITA';
};
const allExamples=[...examples,...uploadedExamples];
async function openExample(entry,button) {
  if(!entry)return note('This example is unavailable.');
  const guard=()=>button.isConnected&&$('dialog').open;
  try {
    if(entry.load)note('Loading '+entry.title+'…');
    const incoming=entry.load?await entry.load():entry.create();
    const {SONG_NOTES}=await import('./song-notes.mjs');
    if(SONG_NOTES[entry.id]&&incoming.notes==null)incoming.notes=SONG_NOTES[entry.id];
    if(!guard())return;
    projectFromJSON(incoming);
    if(await loadProject(incoming,{source:'Example · '+(entry.catalog??EXAMPLE_CATALOG[entry.id])?.creator,key:'example:'+entry.id,exampleId:entry.id,guard})){
      scopeClicks.clear();mutedVoices.fill(false);soloState=null;refreshMixer();
      $('dialog').close();note('Opened '+entry.title+'. Press Play to listen, or Story to read what it is about.');
    }
  }catch(error){if(guard())note('Could not open '+entry.title+': '+error.message);}
}

function dashboardCard(record,tag){
  return `<button class="project-card" type="button" ${tag}><strong>${escape(record.name)}</strong>
    <span class="project-card-meta">${escape(record.source??'Project')}${record.voices?' · '+record.voices+' voices':''}${record.patterns?' · '+record.patterns+' patterns':''}</span>
    <time>${escape(projectDate(record.time))}</time></button>`;
}
async function fileDialog() {
  openDialog('Project dashboard',`<div class="dialog-actions project-dashboard-actions"><button class="button" id="import-json">${icon('open')}Import file</button><button class="button" id="new-project">${icon('plus')}New blank</button><button class="button play" id="open-example">Browse examples</button></div>
    <p class="dashboard-note">Projects are stored in this browser. Unsaved drafts are preserved before you open something else.</p>
    <p class="dashboard-note" id="dashboard-plugins" hidden></p>
    <div id="dashboard-expert"></div>
    <div id="project-dashboard-grid" class="project-dashboard-grid"><p>Loading projects…</p></div>`);
  $('dialog').classList.add('dashboard-dialog');
  const grid=$('project-dashboard-grid'), guard=()=>grid.isConnected&&$('dialog').open;
  $('import-json').onclick=()=>$('import-file').click();
  learnFormats().then(all=>Promise.all(all.map(async importer=>[importer,await plugins.find(importer.id)]))).then(list=>{
    const line=$('dashboard-plugins');if(!line||!guard())return;
    line.innerHTML=list.map(([importer,plugin])=>'<a href="'+importer.home+'" target="_blank" rel="noopener">'+escape(importer.id)+'</a> '+(plugin?escape(plugin.version)+' is here: Import file also opens '+escape(importer.extensions.join(', '))+(plugin.examples.length?', and Browse examples has '+(plugin.examples.length===1?'one more song':plugin.examples.length+' more songs'):'')+'.':'is not here. With this plugin, Import file also opens '+escape(importerFiles(importer))+'.')).join('<br>');line.hidden=false;
    for(const [importer,plugin] of list)if(plugin?.options.length){
      const box=document.createElement('details');box.className='expert';box.open=Object.keys(chosenOptions(plugin,expert[plugin.id])).length>0;
      box.innerHTML='<summary>Expert conversion · '+escape(importer.name)+'</summary>'+expertForm(plugin);
      $('dashboard-expert').append(box);bindExpert(box,plugin);
    }
  });
  $('new-project').onclick=async()=>{try{if(await loadProject(starterProject(false),{source:'New blank',guard}))$('dialog').close();}catch(error){note(error.message);}};
  $('open-example').onclick=exampleDialog;
  const entries=await projectLibrary.list();
  if(!guard())return;
  const legacy=snapshots.map((item,index)=>({...projectEntry('saved',item.project,{id:'legacy:'+index,source:'Saved version',time:item.time}),legacy:index}));
  const saved=[...entries.filter(e=>e.kind==='saved'),...legacy].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  const recent=entries.filter(e=>e.kind==='recent').slice(0,24);
  const recovered=entries.filter(e=>e.kind==='recovery').slice(0,24);
  const current=projectEntry('recovery',project,{id:'active-draft',source:draftMeta.dirty?'Current unsaved draft':'Current working draft',time:draftMeta.time});
  const section=(title,records,empty,extra='')=>`<section class="dashboard-section"><h3>${title}<span>${records.length}</span></h3>${extra}<div class="project-card-list">${records.length?records.map(e=>dashboardCard(e,`data-library-id="${escape(e.id)}"`)).join(''):`<p class="dashboard-empty">${empty}</p>`}</div></section>`;
  grid.innerHTML=section('Saved',saved,'Use Save to create a version.')+section('Recent opened',recent,'Open a project or example to see it here.')+section('Recovery',recovered,'No older recovery copies.',dashboardCard(current,'id="resume-current-draft"'));
  if(damagedDraft)grid.insertAdjacentHTML('beforeend','<button id="download-damaged-draft" class="button">Download unreadable original autosave</button>');
  $('download-damaged-draft')?.addEventListener('click',()=>download(damagedDraft,'-recovery.json','application/json'));
  $('resume-current-draft').onclick=()=>$('dialog').close();
  const available=new Map([...saved,...recent,...recovered].map(e=>[e.id,e]));
  grid.querySelectorAll('[data-library-id]').forEach(button=>button.onclick=async()=>{
    const entry=available.get(button.dataset.libraryId);if(!entry)return;
    button.disabled=true;
    try {
      if(entry.exampleId){await openExample(allExamples.find(e=>e.id===entry.exampleId),button);return;}
      const input=entry.legacy!==undefined?clone(snapshots[entry.legacy].project):await projectLibrary.get(entry.id);
      if(!guard())return;
      if(input?.rawText){download(input.rawText,'-recovery.json','application/json');return;}
      if(!input)throw new Error('This stored project is unavailable.');
      if(await loadProject(input,{source:entry.kind==='saved'?'Saved version':entry.kind==='recovery'?'Recovery copy':entry.source,key:entry.id.replace(/^recent:/,''),guard})){
        $('dialog').close();note('Opened '+entry.name+'.');
      }
    }catch(error){note(error.message);}finally{button.disabled=false;}
  });
}

// Songs that come with plugins, once those are found.
async function pluginExamples(){
  const lists=await Promise.all(IMPORTERS.map(async({id})=>{const plugin=await plugins.find(id);return (plugin?.examples??[]).map(e=>({...e,kind:'Music',plugin:id,catalog:{creator:e.creator,added:e.added,meta:[...e.meta,id]},load:()=>plugins.example(plugin,e)}));}));
  return lists.flat().filter(e=>!allExamples.some(own=>own.id===e.id));
}
function exampleDialog() {
  showExamples([]);
  const shown=$('back-to-projects');
  pluginExamples().then(more=>{
    // Only while the list is open and nothing has been chosen from it.
    if(!more.length||!shown.isConnected||!$('dialog').open||$('dialog-content').querySelector('[data-example]:disabled'))return;
    const top=$('dialog').scrollTop,at=document.activeElement?.dataset?.example;showExamples(more);$('dialog').scrollTop=top;
    if(at)$('dialog-content').querySelector('[data-example="'+at+'"]')?.focus({preventScroll:true});
  });
}
function showExamples(more) {
  // Catalog metadata is static; loading the dashboard does not instantiate
  // every song. Only the selected card loads its project.
  const grouped=new Map();
  const offered=[...allExamples,...more];
  for(const entry of offered){
    const meta=entry.catalog??EXAMPLE_CATALOG[entry.id]??{creator:'Tracker originals',added:null,meta:entry.meta??[]};
    const item={...entry,catalog:meta};
    if(!grouped.has(meta.creator))grouped.set(meta.creator,[]);
    grouped.get(meta.creator).push(item);
  }
  const order=(a,b)=>(Date.parse(b.catalog.added)||0)-(Date.parse(a.catalog.added)||0);
  const groups=[...grouped.values()].map(list=>list.sort(order)).sort((a,b)=>order(a[0],b[0]));
  openDialog('Examples',`<div class="dialog-actions catalog-actions"><button class="button" id="back-to-projects">Project dashboard</button></div><p>By creator, newest catalog commit first. Added dates come from Git history; actual composition may be earlier.</p>
    ${groups.map(list=>`<section class="example-creator"><h3>${escape(list[0].catalog.creator)} <span>${list.length}</span></h3><div class="catalog-grid">${list.map(entry=>`<button class="project-card example-card" data-example="${escape(entry.id)}"><strong>${escape(entry.title)}</strong><span>${escape(entry.description)}</span><div class="example-chips">${entry.catalog.meta.map(x=>`<small>${escape(x)}</small>`).join('')}</div><time>Added ${escape(projectDate(entry.catalog.added))}</time></button>`).join('')}</div></section>`).join('')}`);
  $('dialog').classList.add('catalog-dialog');
  $('back-to-projects').onclick=fileDialog;
  $('dialog-content').querySelectorAll('[data-example]').forEach(button=>button.onclick=async()=>{
    const choices=[...$('dialog-content').querySelectorAll('[data-example]')];
    choices.forEach(c=>c.disabled=true);
    await openExample(offered.find(e=>e.id===button.dataset.example),button);
    choices.forEach(c=>c.disabled=false);
  });
}

function download(text, suffix, type) {
  downloadBlob(new Blob([text], {type}),suffix,project.name);
}
function downloadBlob(blob,suffix,title) {
  const filename = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'macro-tracker';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + suffix;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let waveExportWorker=null;
function cancelWaveExport(){
  if(waveExportWorker){waveExportWorker.terminate();waveExportWorker=null;}
}
$('dialog').addEventListener('close',cancelWaveExport);
function exportWave(format) {
  cancelWaveExport();
  const title=project.name,snapshot=compactProject(project);
  openDialog('Export stereo WAV', '<p>Rendering one complete song in the background. Your project stays unchanged.</p><progress id="wave-export-progress" value="0" max="100" aria-label="Audio export progress"></progress><p id="wave-export-status" role="status">Preparing…</p><div class="dialog-actions"><button class="button" id="wave-export-cancel">Cancel</button></div>');
  const status=$('wave-export-status'),progress=$('wave-export-progress'),button=$('wave-export-cancel');
  const back=()=>{cancelWaveExport();exportDialog();};
  button.onclick=back;
  const failure=message=>{cancelWaveExport();setText(status,message);setText(button,'Back');};
  try{
    const worker=waveExportWorker=new Worker(new URL('./wav-export-worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=event=>{
      if(waveExportWorker!==worker||!status.isConnected||!$('dialog').open)return;
      const result=event.data;
      if(result.type==='progress'){
        progress.value=result.percent;setText(status,'Rendering '+result.percent+'%');
      }else if(result.type==='done'){
        downloadBlob(result.blob,format==='float32'?'-float32.wav':'.wav',title);
        cancelWaveExport();$('dialog').close();note('Stereo WAV exported.');
      }else if(result.type==='error')failure(result.message);
    };
    worker.onerror=()=>failure('WAV export failed in this browser.');
    worker.postMessage({project:snapshot,format});
  }catch(error){failure(error.message??String(error));}
}

let chipExportWorker=null;
function cancelChipExport(){if(chipExportWorker){chipExportWorker.terminate();chipExportWorker=null;}}
$('dialog').addEventListener('close',cancelChipExport);
function exportChipSong(){
  cancelChipExport();const title=project.name;
  openDialog('Export song for chip','<p>Compressing in the background. Your editable project stays unchanged.</p><p id="chip-export-status" role="status">Preparing…</p><div class="dialog-actions"><button class="button" id="chip-export-cancel">Cancel</button></div>');
  const status=$('chip-export-status'),button=$('chip-export-cancel');
  button.onclick=()=>{cancelChipExport();exportDialog();};
  const fail=message=>{cancelChipExport();setText(status,message);setText(button,'Back');};
  try{
    const worker=chipExportWorker=new Worker(new URL('./song-export-worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=event=>{
      if(chipExportWorker!==worker||!status.isConnected||!$('dialog').open)return;
      const result=event.data;
      if(result.type==='error')return fail(result.message);
      if(result.type!=='done')return;
      downloadBlob(new Blob([result.bytes],{type:'application/octet-stream'}),'.esptb',title);
      cancelChipExport();$('dialog').close();
      note('Saved '+title+' · '+(result.bytes.length/1024).toFixed(1)+' KiB. '+(result.bytes.length>98304?'Too large for the ESP32 96 KiB song area; ESP8266 needs reserved scratch.':'Requires compatible player firmware and configured storage.'));
    };
    worker.onerror=()=>fail('Chip export failed in this browser.');
    worker.postMessage({project});
  }catch(error){fail(error.message??String(error));}
}
let synthExportWorker=null;
function cancelSynthExport(){if(synthExportWorker){synthExportWorker.terminate();synthExportWorker=null;}}
$('dialog').addEventListener('close',cancelSynthExport);
function exportSynthSong(){
  cancelSynthExport();const title=project.name;
  openDialog('Export ESP32Synth','<p>Preparing a compact C++ song header for ESP32Synth 2.6.1. Uses one custom waveform voice, preserving the tracker’s macros, LFSR, panning and clock. Requires 48 kHz output; one full arrangement, then silence.</p><p id="synth-export-status" role="status">Packing…</p><div class="dialog-actions"><button class="button" id="synth-export-cancel">Cancel</button></div>');
  const status=$('synth-export-status'),button=$('synth-export-cancel');
  button.onclick=()=>{cancelSynthExport();exportDialog();};
  const fail=message=>{cancelSynthExport();setText(status,message);setText(button,'Back');};
  try{
    const worker=synthExportWorker=new Worker(new URL('./esp32synth-export-worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=event=>{
      if(synthExportWorker!==worker||!status.isConnected||!$('dialog').open)return;
      const result=event.data;
      if(result.type==='error')return fail(result.message);
      if(result.type!=='done')return;
      downloadBlob(new Blob([result.text],{type:'text/plain'}),'_esp32synth.h',title);
      cancelSynthExport();$('dialog').close();
      note('ESP32Synth header saved · '+(result.packedBytes/1024).toFixed(1)+' KiB packed song data. Setup example included.');
    };
    worker.onerror=()=>fail('ESP32Synth export failed in this browser.');
    worker.postMessage({project});
  }catch(error){fail(error.message??String(error));}
}
// Releases and key cells as older trackers know them: release macros and ordinary triggers.
const forOldTrackers=project=>withoutKeys(project)===project?project:withoutKeys(flattenLanes(project),{live:true});
function exportDialog() {
  openDialog('Export project', `<div class="options-list">
    <button class="button" id="export-json"><span>Project file (.esptm)</span><span class="option-note">The whole project, small and editable. Opens in this version or newer</span></button>
    <button class="button" id="export-song-file"><span>Song for the chip (.esptb)</span><span class="option-note">For compatible LittleFS-enabled player firmware</span></button>
    <button class="button" id="export-legacy-json"><span>Legacy JSON</span><span class="option-note">Flattened macro arrays for older trackers</span></button>
    <button class="button" id="export-wav"><span>WAV audio</span><span class="option-note">48 kHz · 16-bit stereo · lossless</span></button>
    <button class="button" id="export-wav-float"><span>WAV audio (float)</span><span class="option-note">48 kHz · 32-bit float stereo · for editing</span></button>
    <button class="button" id="export-esp32synth"><span>ESP32Synth header</span><span class="option-note">48 kHz · compact custom-wave song source</span></button>
    <button class="button" id="export-shared-h"><span>Shared C header</span><span class="option-note">Macro component pointers and sequence bytes</span></button>
    <button class="button" id="export-h"><span>Legacy C header</span><span class="option-note">Inline macro arrays and sequence bytes</span></button>
  </div><p>To hear this song on an ESP32 that has the player, open <a href="./board.html" target="_blank" rel="noopener">Songs on your board</a>: it is in the list there.</p><p><strong>Song for the chip</strong> cannot be opened here again, so keep the project file too. The C header contains the data, the engine clock, per-macro rate divisors and groove timing settings, and the loop and trigger conventions.</p>`);
  $('export-json').addEventListener('click', () => {
    download(tidyJSON(compactProject(project)) + '\n', '.esptm', 'application/octet-stream');
    $('dialog').close();
  });
  $('export-wav').addEventListener('click',()=>exportWave('pcm16'));
  $('export-wav-float').addEventListener('click',()=>exportWave('float32'));
  $('export-song-file').addEventListener('click',exportChipSong);
  $('export-esp32synth').addEventListener('click',exportSynthSong);
  $('export-legacy-json').addEventListener('click',()=>{download(tidyJSON(withOldNoise(forOldTrackers(project)))+'\n','-legacy.json','application/json');$('dialog').close();});
  $('export-shared-h').addEventListener('click',()=>{download(cHeader(project,{shared:true}),'_tracker_shared.h','text/plain');$('dialog').close();});
  $('export-h').addEventListener('click', () => {
    download(cHeader(project), '_tracker.h', 'text/plain');
    $('dialog').close();
  });
}

function showGuide() {
  openDialog('Tracker guide', `
    <p><strong>Sequence.</strong> Each row lasts as many steps as the Groove says (6 by default). A step is one tick of the adjustable 12–1920 Hz engine clock (60 Hz default), and a macro at rate ×1 plays one of its steps in each. A note with a macro index triggers that voice; a pitch-only note changes the base without restarting the running macro. An empty cell continues the current macro. Retriggers start at macro step 0, including when they select the same macro.</p>
    <p><strong>Song order.</strong> Song plays the full arrangement (P01, P02, … by default), continuously carrying active macros into the next pattern. Edit Order to rearrange or repeat patterns; Loop song wraps the order. Each entry plays once, from row 0 to loop end when the pattern loop is enabled, otherwise its full length. Pattern mode auditions only the selected pattern and respects its individual loop start/end. Comparing patterns switches to Pattern mode. Shift+Space starts at the selected order occurrence in Song mode. Drag the transport seek bar to jump to another position. First/Last jump to row 000 of the first or last sequence occurrence; Previous/Next jump to row 000 of adjacent occurrences. In Pattern mode these buttons use the pattern bank. Groove and Tempo live together in Song order.</p>
    <p><strong>Notes and macros.</strong> A row may have a note, a macro, or both. Both: the note starts with that macro. A note alone changes the pitch of what sounds. A macro alone starts on the pitch that the voice has. <code>===</code> (key \\) lets the key go, <code>---</code> (key -) cuts the voice.</p>
    <p><strong>Release.</strong> <strong>+ Release</strong> adds steps behind the loop of a macro. They play when the key goes up, at once and from any step, and then go round in a loop of their own, for example one step of volume 0. REL values there start from what sounded when the key went up, so one fade fits every note. A macro without a release plays its release macro once, or falls silent.</p>
    <p><strong>Takes over.</strong> A macro may take over only some things: pitch, duty, volume, noise, pan or phase. Switch the others off below the macro, and they go on as the macro before had them, each at its own step and in its own loop. So a macro with only Volume lit gives an arpeggio a new swell and the arpeggio never stumbles. When the key goes up, each goes to the release of its own macro. What has no release goes on, only the volume falls silent. After silence a macro always takes everything.</p>
    <p><strong>Volume.</strong> The inline sequence V column accepts hexadecimal 0–F in Edit mode. Blank leaves the volume unchanged, and volume-only edits never retrigger a macro. Macro Volume is 0–255 per step. Output amplitude = macro volume × inline volume / 15; PWM duty remains independent. Hardware needs separate amplitude control to reproduce this.</p>
    <p><strong>Mixer.</strong> A fader (0–200 %), a pan and a name for each voice. They come after macros and patterns, so nothing in the song has to be rewritten, and they are saved, exported and undone like any other change. The pan is added to that of the macros. Mute and solo are only for listening. Double-click a slider to set it back.</p>
    <p><strong>Tempo.</strong> At tempo 150, the Groove is steps/row. Other tempos distribute Groove × 150 / tempo across whole steps; macro timing is unchanged.</p>
    <p><strong>Macros.</strong> Edit <code>pitches[256]</code> and <code>duties[256]</code> with ABS or REL on each step. A byte spans 64 semitones in four fine steps each. ABS is an unsigned byte (0–255). REL is a signed byte (−128 to +127) added to the unsigned base, yielding effective pitch −128 to 382 without wrapping. Existing files keep their two’s-complement byte encoding. Sequence pitch also accepts notes such as C4+1. Enable Advanced → Expert limits to create up to 16,384 steps per macro and 1,024 macros, within the aggregate memory limit. Existing imported projects are not shortened.</p>
    <p><strong>Timing.</strong> Set the engine clock in the transport to 12–1920 Hz. A macro uses its own Rate (×1, 1/2, 1/4, 1/8, 1/16, 1/32), holding every step for 1, 2, 4, 8, 16 or 32 engine ticks. Fractional Hz is supported to 0.001 Hz. The sequence advances one row per Groove steps (6 = 10 rows/second at 60 Hz, tempo 150). Buffered PCM is required above 60 Hz for exact audio timing. Changing the Groove during playback takes effect at the next row. Loop end is exclusive. In a macro it also sets the active length. Duty 0 mutes that step while its macro clock advances. When a finite sequence ends, the macros keep looping. Stop resets all voices to muted.</p>
    <p><strong>Views.</strong> The green row is the one that plays; the white line shows which of its steps does. Click a row number to move the player there, or the space below the number in a tall row to move it to that step. Click Rows to number them in hexadecimal or decimal. + and − beside the oscilloscopes set how much sound they show; the numbers next to them are the step inside the row and how many it has. Zoomed rows and oscilloscopes show ↺: click it to go back.</p>
    <p><strong>Panel splitter.</strong> Drag the divider to resize the editor and Rainfall (width side by side, height when stacked). Use arrow keys or double-click / Enter to reset. Sizes are remembered locally. Wide arrangements stack automatically; choose Side by side to override.</p>
    <p><strong>Follow-mode.</strong> In Sequence, keep the audible row and the selection centered, with Rainfall aligned beside it. Turn Follow-mode off to browse and edit without moving the cursor automatically.</p>
    <p><strong>Rainfall.</strong> Time runs down, and pitch runs left to right within each voice. Each sequence row shows its individual steps. Choose 1–16 voices in Song order; older projects default to four. More than four independent hardware PWM pitches may require a software mixer / I²S. Voice color mode uses voice hue, duty saturation (white at extremes) and volume opacity; Duty hue mode maps duty directly to hue, with volume opacity. Macro hue colors by the active macro index consistently across voices, with volume opacity and the same shaded notes. Individual voice scopes appear above the editor; the summed mix and live registers are always visible above Rainfall. Click a voice scope or its register to mute/unmute it; double-click to solo/unsolo it, restoring prior mutes. Unified overlays the four voices on one pitch axis. Pitch view lets you choose Smooth (animated pan/zoom), Snap (one redraw per changed range), or Full range (Unified fixed −128…382, no horizontal zoom). Switching back to Separate selects Snap. Click a voice's header in either panel to mute or unmute it; Shift-click rainfall headers selects the preview voice. Compare overlays another entry as outlines. On the Macros tab, select a rainfall lane and set Preview base to audition the selected macro.</p>
    <p><strong>Piano entry.</strong> In Macros, press piano keys or hold the on-screen piano above Rainfall to audition the selected macro. Multiple fingers are independent; the −/+ buttons change octave. Use Piano keys to focus audition after editing a field. In Sequence, turn Edit mode on and focus a pitch cell. Z S X D C V G B H N J M play C-3 through B-3; Q 2 W 3 E R 5 T 6 Y 7 U play C-4 through B-4. Extra keys , L . ; / play C-4 through E-4; I 9 O 0 P [ = ] play C-5 through G-5. Hold Shift to lower the entire bottom keyboard row one octave (including , L . ; /), or raise the entire top row one octave (including I 9 O 0 P [ = ]). Extended notes above base byte 255 can be auditioned only; they are never wrapped into a sequence. Hold a key to audition the selected Macro at its configured rate, then release to play its paired Release macro once (no looping). Stop silences playback and audition. Auto Macro on fills empty macro cells; off leaves pitch-only events. Existing macro assignments are preserved. Each note enters immediately and advances one row. Delete/Backspace clears the trigger. Edit mode off auditions without writing. Pitch and Macro cells are cursor-only. Use 1–0 in a Macro cell to choose the mapped macro, or Alt+1–0 in Pitch; change assignments under Keys. Arrow keys navigate, Space starts at row 0 or pauses; Shift+Space starts at the selected row. The Play button starts from the cursor when stopped, and the seek bar jumps to a row even while playing.</p>
    <p><strong>Audio.</strong> Buffer is the default audio engine. It renders continuous PWM samples ahead at the device sample rate with a 250 ms target lookahead (750 ms on touch devices, more after a dropout, 3 seconds while hidden). Playback continues in a background tab or the Macros editor; the browser may still suspend audio when the device sleeps. The playhead follows audible frames, and edits regenerate queued audio at a frame boundary. Click Buffer to switch to the oscillator engine for comparison (noise projects require Buffer). Macro Noise 0 disables the gate; 1–255 clocks a separate 15-bit LFSR logarithmically from 16 Hz to 16 kHz whose bit is ANDed with PWM. Stop cancels all scheduled audio, including live audition and release.</p>
    <p><strong>Examples.</strong> Open an original song or a macro experiment from Examples. Each has editable patterns and macros for comparison, playback, and export.</p>
    <p><strong>Editing.</strong> Use Up, Down, or Enter to move through cells. Drag over cells, or hold Shift and use the arrows, to select a block: Merge makes one cell of its rows, per voice. The Steps button shows how many steps each row lasts; type a number to change one row, or clear it to follow the groove. With Advanced tempo on, row height is time: drag the line under a number in Rows or Steps to change it. In Edit mode, drag the line above a note to start it at another row: the cells above and below fit themselves around it. Hold Shift to move everything after it in that voice too. Alt + Up / Down does the same for the selected cell. Paste tab-separated sequence pitch, macro and volume columns or macro pitch, duty and volume columns. Save stores a version in this browser. Export a project file (.esptm) for a portable copy; Open → Import file reads it, and the .json files from before.</p>
    <p><strong>Plugins.</strong> FamiTracker modules (.ftm, .0cc, .dnm) and whatever else a plugin knows are opened by a plugin, <a href="https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm" target="_blank" rel="noopener">esp32-macro-tracker-ftm</a>. The tracker finds it by itself when it is on the same website. Choose Open → Import file. A plugin can also bring songs of its own; they appear in Examples.</p>
    <p><strong>License.</strong> The tracker and its ESP8266 and ESP32 players are free to use under the MIT License. What you make and export is yours, and the built-in songs belong to their composers. <a href="https://github.com/kouzerumatsukite/esp32-macro-tracker#license" target="_blank" rel="noopener">Source code, license and credits</a></p>`);
}

let extending=false;                                    // Shift + arrows move the focus without starting over
$('tracker').addEventListener('focusin', event => {
  const target = event.target.closest('[data-row]');
  if (!target) return;
  const voice = target.dataset.voice === undefined ? undefined : Number(target.dataset.voice);
  if(tab==='macro'&&macroCursorFields().includes(target.dataset.field))macroField=target.dataset.field;
  const row=Number(target.dataset.row);
  if(tab==='sequence'&&voice!==undefined&&target.dataset.field&&mergeTop(row,voice)!==row)return focusSequenceCell(row,voice,target.dataset.field);
  selectRow(row, voice, true);
  // One focused cell is the start of the next selection. A merged one shows as a whole.
  if(tab==='sequence'&&!picking?.active&&!extending)setBlock([row,voice??0],[row,voice??0],voice===undefined&&target.matches('.row-select'));
});

$('tracker').addEventListener('click', event => {
  if(event.target.closest('.neighbor-row'))return;
  if (event.target.closest('[data-step-base]')) return toggleStepBase();
  const voiceHeader = event.target.closest('[data-header-voice]');
  if (voiceHeader) {toggleVoiceMute(Number(voiceHeader.dataset.headerVoice)); return;}
  const whole = event.target.closest('[data-whole-column]');
  if (whole) return whole.dataset.wholeColumn==='noise-switch'?toggleWholeNoise():toggleWholeColumn(whole.dataset.wholeColumn);
  const target = event.target.closest('button[data-row]');
  if (!target) return;
  const row = Number(target.dataset.row);
  selectRow(row);
  if (target.matches('.noise-switch')) return toggleNoise(row);
  if (target.dataset.column) return toggleColumnMode(target.dataset.column,row);
  if (target.dataset.field === 'mode') {
    macroField='mode';
    if(!macroEdit)return;
    update(() => { currentMacro().relative[row] = !currentMacro().relative[row]; }, false);
    syncRow(row, 0);
    const pitch = playingRow(row).querySelector('[data-field=pitch]');
    pitch.defaultValue = pitch.value;
  }
});

$('tracker').addEventListener('click', event => {
  const cell=event.target.closest('.frames-cell[data-row]');
  if(cell&&event.target!==framesInput&&!event.target.matches('.row-grip'))editFrames(Number(cell.dataset.row));
});

$('tracker').addEventListener('dblclick', event => {
  if(event.target.matches('.row-grip')){
    const rows=rowsWith(Number(event.target.closest('tr').dataset.row));
    writeFrames(rows[0],Array(rows.length).fill('-').join('\n'));
    return;
  }
});
// A click on a row number moves the player there. In a tall row, a click below the number moves it to the step drawn there.
// The rows may move under a held pointer, so the place is the one that was pressed. Dragging still selects rows.
function movePlayer(row,into=0) {
  if (transportSongMode()) {
    const orderIndex=selectedSongOrderIndex();
    if (orderIndex < 0) return note('This pattern is not in the song order. Use Pattern mode to play it.');
    seekToOrderRow(orderIndex,row,playing,into);
  } else seekToPatternRow(row,playing,into);
  // The space below a number is no button. The arrow keys go on from the row either way.
  if(!$('tracker').contains(document.activeElement))playingRow(row)?.querySelector('.row-select').focus({preventScroll:true});
}
let stepPress=null;
$('tracker').addEventListener('pointerdown', event => {
  stepPress=null;
  const cell=event.target.closest('#tracker-rows tr[data-row] th');
  if(tab!=='sequence'||!cell||event.button!==0||event.shiftKey||event.target.matches('.row-grip'))return;
  const box=cell.getBoundingClientRect();
  // Holding a finger still selects rows instead.
  stepPress={id:event.pointerId,until:event.pointerType==='touch'?event.timeStamp+400:Infinity,x:event.clientX,y:event.clientY,row:Number(cell.parentNode.dataset.row),
    into:event.target.matches('.row-select')?0:Math.max(0,(event.clientY-box.top)/box.height)};
});
document.addEventListener('pointerup', event => {
  const press=stepPress;stepPress=null;
  if(press&&event.pointerId===press.id&&event.timeStamp<press.until&&Math.hypot(event.clientX-press.x,event.clientY-press.y)<5)movePlayer(press.row,press.into);
});
document.addEventListener('pointercancel',()=>{stepPress=null;});

$('tracker').addEventListener('change', event => {
  if (event.target.matches('.cell-input')) commitCell(event.target);
});

// Browsers may send paste to the document rather than to a focused table cell.
document.addEventListener('paste', event => {
  const target = document.activeElement;
  if (!target?.matches('#tracker-rows .cell-input')) return;
  if ((tab === 'sequence' && !noteEdit)||(tab==='macro'&&!macroEdit)) {event.preventDefault();return;}
  if (pasteGrid(target, event.clipboardData.getData('text/plain'))) event.preventDefault();
});

$('tracker').addEventListener('keydown', event => {
  const target = event.target;
  const seq = tab === 'sequence';
  if(seq&&event.altKey&&!event.ctrlKey&&!event.metaKey&&['ArrowUp','ArrowDown'].includes(event.key)&&target.matches('td.cell-input[data-row]')){
    event.preventDefault();
    if(!noteEdit)return note('Turn on Edit mode to move notes.');
    const voice=Number(target.dataset.voice),row=mergeTop(Number(target.dataset.row),voice),at=cellPlace(row,voice);
    const edge=at.silent?null:cellEdge(project.patterns[at.pattern],voice,at.row,event.shiftKey),to=at.row+(event.key==='ArrowUp'?-1:1);
    if(edge&&to>=edge.min&&to<=edge.max)moveEdge({row,voice,pattern:at.pattern,at:at.row},to,event.shiftKey);
    return;
  }
  if(seq&&target.matches('.cell-input,.row-select')&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing){
    const area=blockArea(),wide=blockIsWide(area);
    if(event.shiftKey&&event.key.startsWith('Arrow')&&block){
      event.preventDefault();
      let [row,voice]=block.end;
      const last=activeGridCount()-1;
      if(event.key==='ArrowUp')row=Math.max(0,(block.end[0]<=block.anchor[0]?area.top:area.bottom)-1);
      if(event.key==='ArrowDown')row=Math.min(last,(block.end[0]>=block.anchor[0]?area.bottom:area.top)+1);
      if(!block.all)voice=Math.max(0,Math.min(VOICES.length-1,voice+(event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0)));
      setBlock(block.anchor,[row,voice],block.all);
      keepRowVisible(row);return;
    }
    const single=blockIsMerged(area)&&area.left===area.right;
    if(wide&&!single&&event.key==='Escape'){event.preventDefault();event.stopPropagation();const row=Number(target.dataset.row),voice=Number(target.dataset.voice??0);setBlock([row,voice],[row,voice],target.matches('.row-select'));return;}
    if(wide&&!single&&(event.key==='Delete'||event.key==='Backspace')){event.preventDefault();if(noteEdit)clearBlockCells();else note('Turn on Edit mode to clear cells.');return;}
  }
  if(target.matches('.frames-cell[data-row]')&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
    const row=Number(target.dataset.row);
    if(/^\d$/.test(event.key)||event.key==='Enter'){event.preventDefault();editFrames(row,event.key==='Enter'?null:event.key);return;}
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();if(noteEdit||timeRows)writeFrames(row,'');else note('Turn on Edit mode or Advanced tempo to change how long a row lasts.');return;}
    if(event.key==='ArrowUp'||event.key==='ArrowDown'){
      event.preventDefault();
      const next=Math.max(0,Math.min(activeGridCount()-1,row+(event.key==='ArrowUp'?-1:1)));
      keepRowVisible(next);playingRow(next)?.querySelector('.frames-cell')?.focus({preventScroll:true});return;
    }
    if(event.key==='ArrowRight'){event.preventDefault();focusSequenceCell(row,0,'base');return;}
  }
  if(!seq&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.isComposing&&target.matches('[data-row]')){
    if(event.code==='Space'){event.preventDefault();if(!event.repeat)toggleMacroEdit();return;}
    if(macroEdit&&event.key.toLowerCase()==='n'&&target.dataset.field==='noise'){
      event.preventDefault();commitCell(target);toggleNoise(Number(target.dataset.row));return;
    }
    if(macroEdit&&event.key.toLowerCase()==='r'&&fullMacro()&&MACRO_COLUMNS[target.dataset.field]){
      event.preventDefault();commitCell(target);toggleColumnMode(target.dataset.field,Number(target.dataset.row));return;
    }
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();
      if(macroEdit&&target.matches('.cell-input'))commitCell(target);
      const row=Math.max(0,Math.min(rowCount()-1,selected+(event.key==='ArrowUp'?-1:event.key==='ArrowDown'?1:0)));
      if(event.key==='ArrowUp'||event.key==='ArrowDown'){
        if(macroEdit)focusMacroCell(row,target.dataset.field||macroField);
        else selectRow(row,undefined,true);
      }else if(macroEdit){
        const fields=macroCursorFields(),index=fields.indexOf(target.dataset.field||macroField);
        focusMacroCell(row,fields[Math.max(0,Math.min(fields.length-1,index+(event.key==='ArrowLeft'?-1:1)))]);
      }else{
        const next=Math.max(0,Math.min(project.macros.length-1,macroIndex+(event.key==='ArrowLeft'?-1:1)));
        if(next!==macroIndex)selectItem(next);
      }
      return;
    }
  }
  if (seq && !event.ctrlKey && !event.metaKey && !event.isComposing && target.matches('[data-row]')) {
    const slot=macroKeySlot(event.code);
    if (slot !== null && !event.shiftKey && (event.altKey || target.matches('[data-field=macro]'))) {
      event.preventDefault();
      if (!event.repeat) selectMacroByKey(slot,target,noteEdit && !event.altKey && target.matches('[data-field=macro]'));
      return;
    }
    if (!event.altKey && noteEdit && target.matches('[data-field=base]')) {
      const key = event.key === '-' || event.code === 'NumpadSubtract' ? 'cut' : event.code === 'Backslash' || event.code === 'IntlBackslash' ? 'off' : null;
      if (key) {event.preventDefault();if(!event.repeat)enterKey(Number(target.dataset.row),Number(target.dataset.voice),key);return;}
    }
    if (!event.altKey && target.matches('[data-field=base], .row-select')) {
      const pitch = pianoKeyPitch(event.code, event.shiftKey);
      const clear = event.key === 'Delete' || event.key === 'Backspace';
      if (pitch !== null || clear) {
        event.preventDefault(); if (event.repeat) return;
        const row=Number(target.dataset.row), voice=target.dataset.voice===undefined?selectedVoice:Number(target.dataset.voice);
        if (!clear) beginAudition(event.code, voice, pitch);
        if (noteEdit) enterPianoNote(row, voice, clear ? null : pitch);
        return;
      }
    }
    if (!event.altKey && noteEdit && target.matches('[data-field=volume]') && (/^[0-9a-f]$/i.test(event.key) || ['Delete','Backspace'].includes(event.key))) {
      event.preventDefault();if(event.repeat)return;
      const row=Number(target.dataset.row),voice=Number(target.dataset.voice);
      const value=/^[0-9a-f]$/i.test(event.key)?parseInt(event.key,16):null;
      const next=editSequenceCell(cellAt(row,voice),'volume',value);
      editCell(row,voice,next);
      syncRow(row,voice);for(const cell of playingRow(row).querySelectorAll('[data-voice="'+voice+'"]'))cell.defaultValue=cell.value;
      if(value!==null)focusSequenceCell(cellStep(row,voice,1),voice,'volume');
      return;
    }
    if (noteEdit && target.matches('[data-field=macro]') && ['Delete','Backspace'].includes(event.key)) {
      event.preventDefault();const row=Number(target.dataset.row),voice=Number(target.dataset.voice);
      const cell=cellAt(row,voice);
      if (cell?.macro != null) editCell(row,voice,editSequenceCell(cell,'macro',null));
      syncRow(row,voice);return;
    }
    if (target.matches('.cell-input') && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const column=Number(target.dataset.voice)*seqStride()+visibleSeqFields().indexOf(target.dataset.field);
      if(!column&&event.key==='ArrowLeft'&&framesShown){playingRow(Number(target.dataset.row))?.querySelector('.frames-cell')?.focus({preventScroll:true});return;}
      const next=Math.max(0,Math.min(VOICES.length*seqStride()-1,column+(event.key==='ArrowLeft'?-1:1)));
      focusSequenceCell(Number(target.dataset.row),Math.floor(next/seqStride()),visibleSeqFields()[next%seqStride()]);return;
    }
  }
  if (!target.matches('[data-row]') || !['ArrowDown','ArrowUp','Enter'].includes(event.key)) return;
  if (event.key === 'Enter' && target.tagName === 'BUTTON') return;
  event.preventDefault();
  if (!seq && target.matches('.cell-input')) commitCell(target);
  const direction=event.key==='ArrowUp'||(event.key==='Enter'&&event.shiftKey)?-1:1;
  const row=seq&&target.dataset.voice!==undefined?cellStep(Number(target.dataset.row),Number(target.dataset.voice),direction):Math.max(0,Math.min(activeGridCount()-1,Number(target.dataset.row)+direction));
  const selector=target.dataset.field?'[data-field="'+target.dataset.field+'"]':'.row-select';
  const voice=target.dataset.voice===undefined?'':'[data-voice="'+target.dataset.voice+'"]';
  if(!seq) selectRow(row,undefined,true);
  else keepRowVisible(row);
  const next=playingRow(row)?.querySelector(selector+voice);
  next?.focus({preventScroll:true});if (!seq && next?.tagName==='INPUT') next.select();
});

function syncChartScroll() {
  if (tab === 'sequence' && currentFrame !== null) { if (followingRow()) requestPlot(); return; }
  const top = $('grid-scroll').scrollTop;
  if (scaledRows()) {
    const scale = tableScale();
    chartStart = Math.min(maxChartStart(), Math.max(0, Math.floor(scale.at(top) + 1e-6)));
    chartOffset = Math.max(0, Math.min(scale.height(chartStart), top - scale.y(chartStart)));
    requestPlot();
    return;
  }
  chartStart = Math.min(maxChartStart(), Math.floor(top / stepHeight));
  chartOffset = top % stepHeight;
  requestPlot();
}

// Ctrl + wheel, which is also what a trackpad pinch sends. Not for the macro table: its rows are steps, not time.
for(const id of ['grid-scroll','rain-scroll'])$(id).addEventListener('wheel',event=>{
  if(!event.ctrlKey||tab!=='sequence')return;
  event.preventDefault();
  wheelZoom+=Math.max(-1,Math.min(1,event.deltaY/40));
  if(Math.abs(wheelZoom)<1)return;
  const step=-Math.sign(wheelZoom);wheelZoom=0;
  const box=$('grid-scroll'),head=$('tracker').tHead?.offsetHeight??0;
  setRowZoom(ZOOMS.indexOf(rowZoom)+step,id==='grid-scroll'?Math.max(0,event.clientY-box.getBoundingClientRect().top-head):null);
},{passive:false});
let wheelZoom=0;
$('grid-scroll').addEventListener('scroll', () => {
  markerGeometry=null;
  updateGridWindow();
  syncChartScroll();
  if ($('grid-scroll').scrollLeft !== lastScopeScrollLeft) alignVoiceScopes();
});

for(const control of [$('rain-voices'),$('rain-axis-voices')])control.addEventListener('click', event => {
  const button = event.target.closest('[data-voice]');
  if (!button || (tab==='macro'&&macroRainNotes.length)) return;
  if (event.shiftKey) {if(tab==='macro')stopAuditions();selectedVoice=Number(button.dataset.voice);setVoiceHeads();updateInspect();renderNoteOptions();refreshPlot();} else toggleVoiceMute(Number(button.dataset.voice));
});

$('rainfall').addEventListener('click', event => {
  if (!chartGeometry) return;
  const {start, live, lane, view, unified, scale, topY} = chartGeometry;
  const x = event.offsetX;
  const voice = unified || x < chartGutter ? undefined : Math.max(0, Math.min(VOICES.length-1, Math.floor((x - chartGutter) / lane)));
  if (event.offsetY < chartAxis) return;
  const index = Math.floor(scale.at(topY + event.offsetY - chartAxis) + 1e-6) - start;
  const targetFrame = live ? view.find(frame => plotRow(frame) === start + index) : null;
  if(live&&songMode()&&(targetFrame?.patternIndex!==patternIndex||targetFrame.orderIndex!==currentFrame.orderIndex||gridSongWindow&&(plotRow(targetFrame)<gridSongWindow.activeBase||plotRow(targetFrame)>=gridSongWindow.activeEnd)))return;
  const row = live ? chartCursor(targetFrame) : start + index;
  if (row != null && row < rowCount()) {
    selectRow(row, voice, true);
  }
});

$('rainfall').addEventListener('keydown', event => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const row = selected + (event.key === 'ArrowUp' ? -1 : 1);
  selectRow(Math.max(0, Math.min(activeGridCount() - 1, row)), undefined, true);
});

$('tab-sequence').addEventListener('click', () => setTab('sequence'));
$('tab-macro').addEventListener('click', () => setTab('macro'));
$('tab-mixer').addEventListener('click', () => setTab('mixer'));
document.querySelector('.tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const names = ['sequence', 'macro', 'mixer'], at = names.indexOf(openTab());
  const next = names[event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (at + (event.key === 'ArrowLeft' ? 2 : 1)) % 3];
  setTab(next);
  $('tab-' + next).focus();
});
$('play').addEventListener('click', togglePlay);
for (const [id,direction] of [['seek-first','first'],['seek-prev','previous'],['seek-next','next'],['seek-last','last']]) {
  $(id).addEventListener('click',()=>jumpTransport(direction));
}
$('seek-position').addEventListener('input', () => {seekDragging = true; updateSeekReadout();});
$('seek-position').addEventListener('change', () => {
  const value = Number($('seek-position').value);
  const destination = seekTimeline().rows[value];
  const resume = playing;
  seekDragging = false;
  if (!destination) return;
  if (transportSongMode()) seekToOrderRow(destination.orderIndex,destination.row,resume);
  else {patternIndex=destination.patternIndex;seekToPatternRow(destination.row,resume);}
});
$('seek-position').addEventListener('blur', () => {seekDragging=false;updateSeekReadout();});

$('stop').addEventListener('click', () => resetTransport());
$('engine-hz').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});
$('engine-hz').addEventListener('change',e=>{
  const raw=e.target.value.trim();
  const rate=/^\d+(?:\.\d*)?$/.test(raw)?normalizeEngineHz(Number(raw)):null;
  if(rate===null){
    e.target.value=engineHz(project);return note('Engine rate must be 12–1920 Hz.');
  }
  e.target.value=String(rate);
  if(rate===engineHz(project))return;
  if(playing)runClock(); // accept actual old-rate audio before rebuilding
  silence(true);stopAuditions();
  update(()=>{project.timingHz=rate;});
  rebaseWallClock();
  if(playing){enableAudio();runClock();}
});
function adjustSpeed(delta) {
  setSpeed(projectGroove(project).map(v=>Math.max(1,Math.min(MAX_FRAMES_PER_ROW,v+delta))));
}
function setSpeed(groove) {
  if (groove.join() === projectGroove(project).join()) return;
  update(() => { project.framesPerRow = groove[0]; project.groove = [...groove]; }, false);
  updateTransport();
  if (tab === 'sequence') updateGridWindow(true);
}
$('step').addEventListener('click', () => {
  if (playing) return;
  if (!currentFrame) transportPatternIndex=patternIndex;
  tickOnce();
  followSongPattern();
  updatePlayingRow();
  updateTransport();
  requestPlot();
});
$('audio-mode').addEventListener('click', switchAudioMode);
$('audio').addEventListener('click', () => {
  if (playing) runClock();
  audioMuted = !audioMuted;
  updateAudioButton();
  rebaseWallClock();
  if (audioMuted) {
    silence(true);
    stopAuditions();
  } else if (playing) {
    enableAudio();
    runClock();
  }
});
$('note-edit').addEventListener('click', toggleNoteEdit);
$('follow-mode').addEventListener('click', toggleFollowMode);
function toggleFollowMode() {
  followMode = !followMode;
  try { localStorage.setItem('esp32-macro-tracker-follow', String(followMode)); } catch {}
  $('follow-mode').setAttribute('aria-pressed', String(followMode));
  const active = followingRow();
  setFollowPadding(active);
  if (active) centerFollowRow(currentFrame.row);
  else syncChartScroll();
  requestPlot();
}
$('undo').addEventListener('click', () => restore(true));
$('redo').addEventListener('click', () => restore(false));
function headingValue(key) {
  return key==='name'?project.name:project.subtitle??(project.artist?'By '+project.artist:'');
}
function fitHeading(field) {
  // Current Chromium uses CSS field-sizing; older browsers only measure when
  // the text changes or the containing header changes width.
  if(CSS.supports('field-sizing','content'))return;
  field.style.height='auto';field.style.height=field.scrollHeight+'px';
}
function syncSongHeading() {
  for(const [id,key] of [['song-title-input','name'],['song-subtitle-input','subtitle']]){
    const field=$(id),value=headingValue(key);
    if(document.activeElement!==field&&field.value!==value){field.value=value;fitHeading(field);}
  }
  setAttr($('project-name'),'aria-label',project.name);
  notesPanel?.sync();
}
// ---- What the song is about ----
// Copies of the built-in songs from before they had notes borrow them, until they get their own.
let builtInNotes=null;
const borrowedNotes=()=>builtInNotes?.[allExamples.find(e=>e.title===project.name&&(!project.artist||e.id==='beyond-the-star-halo-suite'||EXAMPLE_CATALOG[e.id]?.creator===project.artist))?.id]??'';
const songNotes=()=>project.notes??borrowedNotes();
// Seconds since the start of the song, or null when it is not on its way.
function notesTime() {
  if(!transportSongMode()||currentFrame?.row==null)return null;
  const timeline=seekTimeline(),at=timeline.rows[timeline.starts[currentFrame.orderIndex]+currentFrame.row];
  return at?(at.tick+(currentFrame.frameInRow??0))/engineHz(project):null;
}
// The mixer moves while the song plays: volume at once, pan by rendering what is queued again.
let mixerTrim=0;
function editMixer(voice,change,first){
  if(first){mixerSteps.add(rememberHistory());future=[];}
  setMix(project,voice,change,VOICES.length);
  if(change.volume!==undefined)syncVoiceGains(true);
  if(change.pan!==undefined&&!mixerTrim)mixerTrim=requestAnimationFrame(()=>{mixerTrim=0;trimSequenceBuffer();});
}
function mixerDone(){writeDraft();updateButtons();setVoiceHeads();}
mixer=createMixer({root:$('mixer'),edit:editMixer,done:mixerDone,mute:toggleVoiceMute,solo:toggleVoiceSolo,
  voices:()=>VOICES.map((_,v)=>({...mixOf(project,v),muted:voiceMuted(v),solo:soloState?.voice===v,style:voiceStyle(v)})),
  levels:()=>VOICES.map((_,v)=>playing&&!audioMuted&&!voiceMuted(v)?voiceLevel(currentFrame?.voices[v])*mixGain(project,v):0),
  reset(){VOICES.forEach((_,v)=>editMixer(v,{volume:100,pan:0},v===0));mixerDone();mixer.show();}});
notesPanel=createNotesPanel({root:$('song-notes'),button:$('notes-toggle'),limit:MAX_NOTES,read:songNotes,now:notesTime,
  write(text){
    if(text===songNotes())return;
    update(()=>{if(text||borrowedNotes())project.notes=text;else delete project.notes;},false);   // an empty text stays empty
  },
  go(seconds){
    if(project.playMode!=='song'){update(()=>{project.playMode='song';},false);}
    const {rows}=seekTimeline(),to=rows[rowForTime(rows,seconds,engineHz(project))];
    if(to)seekToOrderRow(to.orderIndex,to.row,playing);
  }});
import('./song-notes.mjs').then(({SONG_NOTES})=>{builtInNotes=SONG_NOTES;notesPanel.sync();}).catch(()=>{});
$('rename-project').addEventListener('click',()=>{
  $('song-title-input').focus();
  $('song-title-input').select();
});
for(const [id,key] of [['song-title-input','name'],['song-subtitle-input','subtitle']]){
  const field=$(id);
  field.addEventListener('input',()=>fitHeading(field));
  field.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();event.stopPropagation();field.blur();}
    else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();field.value=headingValue(key);fitHeading(field);field.blur();}
  });
  field.addEventListener('blur',()=>{
    // Keep the existing schema limits and make pasted newlines harmless.
    const value=field.value.replace(/\s*\r?\n\s*/g,' ').trim(),old=headingValue(key);
    if(key==='name'&&!value){field.value=old;fitHeading(field);return note('The song title cannot be empty.');}
    if(value!==old)update(()=>{project[key]=value;},false);
    field.value=value;fitHeading(field);syncSongHeading();
  });
}
if(!CSS.supports('field-sizing','content')){
  let lastHeadingWidth=0;
  new ResizeObserver(entries=>{
    const width=entries[0].contentRect.width;
    if(width===lastHeadingWidth)return;lastHeadingWidth=width;
    fitHeading($('song-title-input'));fitHeading($('song-subtitle-input'));
  }).observe($('song-heading'));
}
$('open').addEventListener('click', fileDialog);
$('save').addEventListener('click', saveSnapshot);
$('export').addEventListener('click', exportDialog);
$('help').addEventListener('click', showGuide);
$('close-dialog').addEventListener('click', () => $('dialog').close());
// Files of other programs are opened by plugins, which are only loaded when somebody chooses such a file.
const plugins=createPlugins({page:location.href,fetch:(...args)=>fetch(...args),Worker,URL,Blob});
const importerFiles=importer=>importer.name+' files ('+importer.extensions.join(', ')+')';
// What a plugin can do differently, if somebody wants that. Kept until the page is closed.
const expert={};
const expertForm=plugin=>plugin.options.map(o=>'<label class="expert-option"><span><strong>'+escape(o.name)+'</strong><small>'+escape(o.help)+'</small></span><select class="field-control" data-expert="'+escape(o.id)+'">'
  +o.choices.map(c=>'<option value="'+escape(c.id)+'"'+(expert[plugin.id]?.[o.id]===c.id?' selected':'')+'>'+escape(c.name)+'</option>').join('')+'</select></label>').join('');
function bindExpert(box,plugin){
  box.querySelectorAll('[data-expert]').forEach(select=>select.addEventListener('change',()=>{(expert[plugin.id]??={})[select.dataset.expert]=select.value;}));
}
// The plugins say what they open, so the file window and the choice of the importer follow them.
let importers=IMPORTERS;
async function learnFormats(){importers=await plugins.importers();$('import-file').accept=acceptedFiles(importers);return importers;}
async function importWithPlugin(importer,name,bytes) {
  const plugin=await plugins.find(importer.id);
  if(!plugin)return openDialog('Plugin needed','<p>'+escape(importerFiles(importer))+' are opened by the '+escape(importer.id)+' plugin, and it was not found next to this tracker or on the website. Check your connection and try again, or get the plugin here:</p><div class="dialog-actions"><a class="button" href="'+importer.home+'" target="_blank" rel="noopener">'+escape(importer.id)+'</a></div>');
  const open=async song=>{
    try {
      const options=chosenOptions(plugin,expert[plugin.id]);
      if(Object.keys(options).length)note('Converting '+name+' with expert options. This can take a while…');
      const {songs,project:incoming,notes}=await plugins.run(plugin,{name,bytes,song,options});
      if(songs){
        openDialog('Choose a song','<div class="dialog-actions">'+songs.map((title,i)=>'<button class="button" type="button" data-plugin-song="'+i+'">'+(i+1)+' · '+escape(title)+'</button>').join('')+'</div>');
        $('dialog').querySelectorAll('[data-plugin-song]').forEach(button=>button.addEventListener('click',()=>open(Number(button.dataset.pluginSong))));
        return;
      }
      const checked=projectFromJSON(incoming);
      if(!await loadProject(checked,{source:importer.name+' file'}))return;
      const text='Imported '+checked.name+' · '+voiceCount(checked)+(voiceCount(checked)===1?' voice, ':' voices, ')+checked.macros.length+' macros.';
      if(!notes.length&&!plugin.options.length){$('dialog').close();return note(text);}
      openDialog('Imported from '+importer.name,'<p>'+escape(text)+'</p><ul>'+notes.map(n=>'<li>'+escape(n[0].toUpperCase()+n.slice(1))+'.</li>').join('')+'</ul>'
        +(plugin.options.length?'<details class="expert"><summary>Convert again with expert options</summary>'+expertForm(plugin)+'<div class="dialog-actions"><button type="button" class="button play" id="convert-again">Convert again</button></div></details>':''));
      if(Object.keys(options).length)note(text);
      bindExpert($('dialog-content'),plugin);
      $('convert-again')?.addEventListener('click',event=>{event.target.disabled=true;event.target.textContent='Converting…';open(song).finally(()=>{if(event.target.isConnected){event.target.disabled=false;event.target.textContent='Convert again';}});});
    } catch(error) {note(error.message);}
  };
  return open();
}
$('import-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ours=/^(?:\xef\xbb\xbf)?\s*\{/.test(String.fromCharCode(...bytes.subarray(0,64)))||/\.esptb$/i.test(file.name);      // a project needs no plugin, and no waiting for one
    const importer=ours?null:importerFor(file.name,bytes,await learnFormats());
    if(importer)return await importWithPlugin(importer,file.name,bytes);
    if(/\.esptb$/i.test(file.name))throw new Error('This is a song for the chip, which cannot be edited any more. Open its project file (.esptm).');
    const incoming = projectFromJSON(JSON.parse(new TextDecoder().decode(bytes)));
    if(await loadProject(incoming,{source:'Imported file'})){
      $('dialog').close();
      note('Imported '+incoming.name+'.');
    }
  } catch (error) {
    note(error instanceof SyntaxError ? 'This is not a project file.' : error.message);
  } finally {
    event.target.value = '';
  }
});

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || $('dialog').open || event.altKey || event.target.closest('.panel-divider')) return;
  const editing = event.target.matches('input:not([readonly]):not([type=range]), textarea, select, [contenteditable=true]');
  const key = event.key.toLowerCase();
  if(tab==='macro'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.isComposing&&event.code==='Space'&&
    (!editing&&!event.target.closest('button,input,textarea,select,.tabs,[contenteditable]')||event.target.id==='piano-audition')){
    event.preventDefault();if(!event.repeat)toggleMacroEdit();return;
  }
  if(tab==='macro'&&!editing&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.isComposing&&
    !event.target.closest('input,textarea,select,[contenteditable],.tabs,#macro-rate')&&
    ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
    event.preventDefault();
    if(event.key==='ArrowUp'||event.key==='ArrowDown'){
      const next=Math.max(0,Math.min(rowCount()-1,selected+(event.key==='ArrowUp'?-1:1)));
      if(macroEdit)focusMacroCell(next,macroField);else selectRow(next,undefined,true);
    }else if(macroEdit){
      const fields=macroCursorFields(),next=Math.max(0,Math.min(fields.length-1,fields.indexOf(macroField)+(event.key==='ArrowLeft'?-1:1)));
      focusMacroCell(selected,fields[next]);
    }else{
      const next=Math.max(0,Math.min(project.macros.length-1,macroIndex+(event.key==='ArrowLeft'?-1:1)));
      if(next!==macroIndex)selectItem(next);
    }
    return;
  }
  if (tab === 'macro' && !editing && !event.ctrlKey && !event.metaKey && !event.isComposing) {
    const pitch = pianoKeyPitch(event.code, event.shiftKey);
    if (pitch !== null) {
      event.preventDefault();
      if (!event.repeat) beginMacroAudition(event.code, pitch);
      return;
    }
  }
  if ((event.ctrlKey || event.metaKey) && key === 's') {
    event.preventDefault();
    if (editing) event.target.blur();
    saveSnapshot();
  } else if ((!editing || (noteEdit && tab === 'sequence' && event.target.matches('[data-field=base]'))) && (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
    event.preventDefault();
    restore(key === 'z' && !event.shiftKey);
    if (noteEdit && tab === 'sequence') focusPitch(selected, selectedVoice);
  } else if (event.code === 'Space' && !editing && (!event.target.closest('button') || event.target.matches('.row-select'))) {
    event.preventDefault();
    if (!event.repeat) {if (event.shiftKey) startAtCursor(selected); else if (playing || currentFrame) togglePlay(); else startAtCursor(0,false);}
  }
});

window.addEventListener('keyup', event => endAudition(event.code));
window.addEventListener('blur', stopAuditions);
document.addEventListener('visibilitychange', () => {
  // Audio scheduling follows the WebAudio clock rather than a visible frame.
  // Hidden pages get extra queued PCM to tolerate throttled JS timers.
  const wasBuffered = sequenceUsesBuffer();
  if (playing) runClock();
  stopAuditions();
  backgroundAudio = document.hidden;
  const isBuffered = sequenceUsesBuffer();
  if (playing && wasBuffered !== isBuffered) {
    silence(true);
    rebaseWallClock();
    if (!isBuffered) soundFrame(currentFrame ?? {voices:Array(VOICES.length).fill(null)});
  }
  if (playing && wasBuffered && isBuffered && !document.hidden) trimSequenceBuffer();
  if (playing) runClock();
  if (!document.hidden) { followSongPattern(); updatePlayingRow(); updateTransport(); requestPlot(); }
});
new ResizeObserver(() => {
  markerGeometry=null;
  refreshGridGeometry();
  updateGridWindow();
  if (followingRow()) { setFollowPadding(true); centerFollowRow(currentFrame.row); }
  syncChartScroll(); requestPlot();
}).observe($('grid-scroll'));
new ResizeObserver(() => { syncChartScroll(); requestPlot(); }).observe($('chart-shell'));
prepareScopes();
const scopeObserver = new ResizeObserver(requestScope);
scopeObserver.observe($('scope-panel'));
scopeObserver.observe($('voice-scope-panel'));
// Match the top of actual sequence rows to the rainfall time axis, accounting
// for wrapping controls, the sticky table header and separate/unified meters.
// Read the actual table geometry instead of assuming a gutter or scrollbar size.
// This also keeps the scopes attached to their columns during horizontal scrolling.
let lastScopeScrollLeft = 0;
function alignVoiceScopes() {
  if(tab==='macro')return;
  const scroller = $('grid-scroll'), viewport = $('voice-scope-viewport');
  lastScopeScrollLeft = scroller.scrollLeft;
  const traces = $('scope-traces');
  const headings = [...$('tracker').querySelectorAll('thead th[scope=colgroup]')];
  const set = (key, value) => {
    if (traces.style.getPropertyValue(key) !== value) traces.style.setProperty(key, value);
  };
  if (headings.length !== VOICES.length) {
    viewport.style.width = '';
    for (const key of ['--scope-span','--scope-columns','--scope-offset']) traces.style.removeProperty(key);
    if(VOICES.length>4){set('--scope-span',VOICES.length*100+'px');set('--scope-columns','repeat('+VOICES.length+',100px)');}
    return;
  }
  const rects = headings.map(heading => heading.getBoundingClientRect());
  const left = viewport.getBoundingClientRect().left;
  const width = scroller.clientWidth;
  if (viewport.style.width !== width + 'px') viewport.style.width = width + 'px';
  set('--scope-span', (rects.at(-1).right - rects[0].left) + 'px');
  set('--scope-columns', rects.map(r => r.width + 'px').join(' '));
  set('--scope-offset', (rects[0].left - left) + 'px');
  const macroHead=$('tracker').querySelector('thead .macro-head'),volHead=$('tracker').querySelector('thead .vol-head');
  setClass($('tracker'),'short-heads',Boolean(macroHead&&macroHead.clientWidth<parseFloat(getComputedStyle(macroHead).fontSize)*3+6));
  setClass($('tracker'),'short-vols',Boolean(volHead&&volHead.clientWidth<parseFloat(getComputedStyle(volHead).fontSize)*1.8+6));
  // The corner above the row numbers (and the Steps column) scrolls along with them.
  const side=$('scope-side'), corner=$('tracker').tHead.rows[0].cells[0].getBoundingClientRect(), gutter=rects[0].left-corner.left;
  setStyle(side,'width',gutter+'px');setStyle(side,'transform','translateX('+(corner.left-left)+'px)');
  setClass(side,'wide',gutter>=70);setClass(side,'tiny',gutter<34);
}
function alignSideBySide() {
  markerGeometry=null;
  alignGridColumns();
  alignVoiceScopes();
  const panels = document.querySelector('.panels');
  // Wide arrangements can wrap to a full-width editor when side-by-side
  // would hide voices. Only couple panel heights while both share a row.
  const sideBySide=matchMedia('(min-width:1000px)').matches &&
    Math.abs(panels.querySelector('.editor').getBoundingClientRect().top-panels.querySelector('.rain').getBoundingClientRect().top)<2;
  if(!sideBySide || !$('tracker').tHead){
    panels.style.removeProperty('--note-bar-height');
    panels.style.removeProperty('--voice-scope-height');
    return;
  }
  const bar = $('scope-panel');
  const voices = $('voice-scope-panel');
  const editorOrigin = $('grid-scroll').getBoundingClientRect().top + $('tracker').tHead.offsetHeight - voices.getBoundingClientRect().height;
  const rainOrigin = $('rainfall').getBoundingClientRect().top + chartAxis - bar.getBoundingClientRect().height;
  const difference = Math.round(editorOrigin - rainOrigin);
  const minMix=tab==='macro'?(matchMedia('(pointer:coarse)').matches?218:202):106;
  const voiceHeight = Math.max(80, minMix - difference);
  const mixHeight = voiceHeight + difference;
  const mixValue = mixHeight + 'px', voiceValue = voiceHeight + 'px';
  if (panels.style.getPropertyValue('--note-bar-height') !== mixValue) panels.style.setProperty('--note-bar-height',mixValue);
  if (panels.style.getPropertyValue('--voice-scope-height') !== voiceValue) panels.style.setProperty('--voice-scope-height',voiceValue);
}
touchPiano=installTouchPiano($('touch-piano'),{press:beginMacroAudition,release:endAudition});
const panelSplitter = installPanelSplitter(document.querySelector('.panels'),$('panel-grip'),$('force-side-by-side'),()=>({voices:VOICES.length,macro:tab==='macro',compact:tab==='sequence'&&compactView}));
const barObserver = new ResizeObserver(alignSideBySide);
for (const el of [$('grid-scroll'), $('editor-controls'), $('note-options'), $('rain-voices'), $('tracker'), document.querySelector('.editor-head'), document.querySelector('.rain .panel-head')]) barObserver.observe(el);
window.addEventListener('resize', alignSideBySide);
updateAudioModeButton();
render();
if(damagedDraft){
  const raw=damagedDraft;
  projectLibrary.put({id:'recovery:unreadable:'+libraryId(),kind:'recovery',name:'Unreadable autosave',source:'Raw recovery JSON',time:new Date().toISOString()}, {rawText:raw})
    .then(()=>{damagedDraft=null;writeDraft(false);}).catch(()=>note('Your unreadable autosave is protected. Export it from Recovery before continuing.'));
}else writeDraft(false);
if(!hadDraft){
  draftMeta.source='Example · Claude';
  projectLibrary.put(projectEntry('recent',project,{id:'recent:example:the-long-way-home',source:draftMeta.source,exampleId:'the-long-way-home'}),null).catch(()=>{});
}

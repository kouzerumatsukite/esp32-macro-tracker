import {macroUsage,bankOrder,remapBank,deleteMacro,bankPayload,singlePayload,parseBankPayload,pasteMacro,appendBank,replaceBank} from './macro-bank.mjs';
import {VOICE_COLORS, rainfallColor, rainfallOpacity, rainfallShade, isMuted, muteVoice, soloVoice, scopeGestures, voiceTitleGlow} from './voice-visuals.mjs';
import {
  HZ, normalizeEngineHz, formatTickTime, formatStepNumber, noiseFrequency, MACRO_RATES, engineHz, macroRate, STEPS, MAX_BANK, MAX_FRAMES_PER_ROW, DEFAULT_TEMPO, MIN_TEMPO, MAX_TEMPO, DEFAULT_VOICES, MAX_VOICES, voiceCount, voiceLabels, resizeProjectVoices, macroPitchByte, MIN_EFFECTIVE_PITCH, MAX_EFFECTIVE_PITCH, pitchRanges, signed, pitchLabel, trackerPitchLabel, pianoKeyPitch, parsePitch,
  blankMacro, blankPattern, starterProject, newClock, copyClock, advance, advanceSong, clockAtSongRow, songPatternEnd, MAX_SONG_ORDER, defaultSongOrder, transportTimeline,
  auditionPattern, projectFromJSON, cHeader, noteCell, releasePreset, newAudition, auditionSlot, auditionPress, auditionRelease, auditionSample, auditionStop, macroKeySlot, defaultMacroKeys, clockAtRow, unifiedPitchRange
} from './engine.mjs';
import {examples, uploadedExamples, initialProject} from './examples.mjs';
import {BufferedStream} from './audio-buffer.mjs';
import {occurrenceForPattern, editOrder, orderHue, transportJump} from './song-order-controls.mjs';
import {windowRows, rowTop, ensureVisibleScroll, centerScroll} from './grid-window.mjs';
import {songWindow,songWindowRow,seekHistory,appendFrameHistory} from './song-window.mjs';
import {RainFrameTiles,RainCanvasTiles,RAIN_TILE_ROWS,rainTileStarts,rainNoteRuns} from './rainfall-tiles.mjs';
import {RainPitchMotion,pitchProjection,projectionRange,rainGlyphExtent,rainGlyphCenter,RAIN_PITCH_VIEWS,fixedPitchView,fixedPitchScales,pitchMotionEnabled} from './rainfall-pitch.mjs';

import {installPanelSplitter} from './panel-split.mjs';

const $ = id => document.getElementById(id);
// Hot-path DOM updates must not invalidate style/layout for unchanged values.
const setText = (node,value) => { if (node.textContent !== String(value)) node.textContent = value; };
const setAttr = (node,key,value) => { const next=String(value); if(node.getAttribute(key)!==next) node.setAttribute(key,next); };
const setStyle = (node,key,value) => { const next=String(value); if(node.style.getPropertyValue(key)!==next) node.style.setProperty(key,next); };
const setValue = (node,key,value) => { if(node[key]!==value) node[key]=value; };
const setClass = (node,key,on) => { if(node.classList.contains(key)!==Boolean(on)) node.classList.toggle(key,Boolean(on)); };
const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const escape = value => String(value).replace(/[&<>"']/g, char => (
  {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]
));
const digits = (n, length = 3) => String(n).padStart(length, '0');
const macroId = index => 'M' + digits(index, 2);
const patternId = index => 'P' + digits(index + 1, 2);
const integer = text => /^-?\d+$/.test(text) ? Number(text) : NaN;
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const clone = value => structuredClone(value);
const autosaveKey = 'esp32-macro-tracker-v1-draft';
const snapshotsKey = 'esp32-macro-tracker-v1-snapshots';
const colors = VOICE_COLORS;
let sequenceTitleNodes=[], scopeTitleNodes=[], rainTitleNodes=[], rainAxisNodes=[];
const chartGutter = 42;
const chartAxis = 55;
const stepHeight = 28;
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
    if(target.id==='rainfall'||target.classList.contains('meter-trail'))chartChanged=true;
    else scopeChanged=true;
  }
  if(chartChanged)requestPlot();
  if(scopeChanged)requestScope();
});
// Panels scrolled out of view are not painted. Playback state still advances;
// they repaint from it as soon as they come within reach.
const offscreen=new Set();
const panelObserver=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(isIntersecting)offscreen.delete(target);else offscreen.add(target);
  }
  requestPlot();requestScope();
},{rootMargin:'120px'});
const rainPanel=document.querySelector('.rain'), voiceScopePanel=$('voice-scope-panel');
panelObserver.observe(rainPanel);panelObserver.observe(voiceScopePanel);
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
let tab = 'sequence';
let noteEdit = false;
let followMode = true;
let patternIndex = 0;
let selectedOrderIndex = 0;
let orderScrollLeft = 0;
let macroScrollLeft = 0;
const selectedSongOrderIndex = () => occurrenceForPattern(project.songOrder, patternIndex, selectedOrderIndex);
let macroIndex = 0;
let selected = 0;
let selectedVoice = 0;
let base = 144;
let compareIndex = null;
let rainfallMode = 'default';
let rainPitchView='smooth';
let unifiedRain = false;
let VOICES=voiceLabels(DEFAULT_VOICES);
const mutedVoices = Array(MAX_VOICES).fill(false);
let soloedVoice = null;
const voiceMuted = voice => isMuted(mutedVoices,soloedVoice,voice);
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
const SCOPE_SECONDS = .02;
const SCOPE_FFT = 4096;
const scopeBuffer = new Float32Array(SCOPE_FFT);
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
let auditionTimer;
const waves = new Map();

try {
  const stored = localStorage.getItem(autosaveKey);
  project = initialProject(stored);
  followMode = localStorage.getItem('esp32-macro-tracker-follow') !== 'false';
  const layout = localStorage.getItem('esp32-macro-tracker-unified');
  if (layout === 'true') unifiedRain = true;
  if (localStorage.getItem('esp32-macro-tracker-audio') === 'oscillator') audioMode = 'oscillator';
  const savedRainfallMode = localStorage.getItem('esp32-macro-tracker-rainfall-color');
  if (['default','voice','duty','macro'].includes(savedRainfallMode)) rainfallMode = savedRainfallMode;
  const savedPitchView=localStorage.getItem('esp32-macro-tracker-pitch-view');
  if(RAIN_PITCH_VIEWS.includes(savedPitchView))rainPitchView=savedPitchView;
  if(fixedPitchView(rainPitchView))unifiedRain=true;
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
const currentMacro = () => project.macros[macroIndex];
const bankItems = () => tab === 'sequence' ? project.patterns : project.macros;
const itemIndex = () => tab === 'sequence' ? patternIndex : macroIndex;
const rowCount = () => tab === 'sequence' ? currentPattern().rows.length : currentMacro().loopend;
const chartCursor = frame => tab === 'sequence' ? frame?.row : frame?.voices[selectedVoice]?.step;
const playbackSpeed = () => tab === 'sequence' ? project.framesPerRow : 1;
const playbackTempo = () => tab === 'sequence' ? project.tempo : DEFAULT_TEMPO;
const seqFields = ['base','macro','volume'];
const macroFields = ['pitch','duty','volume','noise'];
const hexVolume = v => v == null ? '' : v.toString(16).toUpperCase();
function editSequenceCell(existing, field, value) {
  const next = existing ? {...existing} : {base:null,macro:null};
  if (field === 'base') {
    next.base = value;
    if (value == null) next.macro=null;
    else if (next.macro == null && project.autoMacro) next.macro=macroIndex;
  } else if (field === 'macro') {
    next.macro=value;
    if (value != null && next.base == null) next.base=144;
  } else if (value == null) delete next.volume;
  else next.volume=value;
  return next.base == null && next.volume == null ? null : next;
}
function parseInlineVolume(text) {
  if (!/^[0-9a-f]$/i.test(text)) throw new Error('Volume must be one hex digit, 0–F.');
  return parseInt(text,16);
}
const songMode = () => tab === 'sequence' && project.playMode === 'song';
const transportSongMode = () => project.playMode === 'song';
let noiseModeActive=project.macros.some(m=>m.noiseFreq?.some(Boolean));
const previewUsesBuffer = () => audioMode === 'buffer' || engineHz(project)>60 || noiseModeActive;
function refreshNoiseMode(){
  const before=previewUsesBuffer();
  noiseModeActive=project.macros.some(m=>m.noiseFreq?.some(Boolean));
  if(before!==previewUsesBuffer()){
    silence(true);stopAuditions();disposeOscillators();rebaseWallClock();
    if(playing)enableAudio();
  }
}
const sequenceUsesBuffer = () => previewUsesBuffer() || backgroundAudio;
// Transport is independent of which editor is visible. Macro keys audition
// separately while the sequence continues on its own clock.
const advancePlayback = state => transportSongMode()
  ? advanceSong(state, project, project.framesPerRow)
  : advance(state, project.patterns[transportPatternIndex], project.macros, project.framesPerRow, null, project.tempo);
const advanceComparison = state => transportCompareIndex === null || transportSongMode() ? null
  : advance(state, project.patterns[transportCompareIndex], project.macros, project.framesPerRow, null, project.tempo);
const plotRow = frame => tab === 'sequence' ? frame.sequenceIndex : frame.tick;
const plotFraction = frame => tab === 'sequence' ? frame.frameInRow / frame.rowFrames : 0;
const plotHeight = frame => tab === 'sequence' ? stepHeight / frame.rowFrames : stepHeight;
const playbackPattern = (index = itemIndex()) => tab === 'sequence'
  ? project.patterns[index]
  : auditionPattern(base, index, selectedVoice,VOICES.length);

function note(message) {
  clearTimeout(statusTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  statusTimer = setTimeout(() => { $('toast').hidden = true; }, 3400);
}

function writeDraft() {
  try {
    localStorage.setItem(autosaveKey, JSON.stringify(project));
    storageOK = true;
  } catch {
    storageOK = false;
  }
  showStorage();
}

function showStorage() {
  $('storage-status').lastElementChild.textContent = storageOK ? 'Saved in this browser' : 'Browser storage unavailable';
}

function saveSnapshot() {
  const next = [{time: new Date().toISOString(), project: clone(project)}, ...snapshots].slice(0, 12);
  try {
    localStorage.setItem(snapshotsKey, JSON.stringify(next));
    snapshots = next;
    writeDraft();
    note('Saved a project version in this browser.');
  } catch {
    note('Browser storage is full or unavailable. Use Export for a project copy.');
  }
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
  past.push(clone(project));
  if (past.length > 60) past.shift();
  future = [];
  change();
  refreshNoiseMode();updateAudioModeButton();
  timelineCache = null;
  clampSelection();
  writeDraft();
  if (full) render();
  else {
    updateButtons();
    refreshPlot();
  }
}

function restore(backward) {
  const source = backward ? past : future;
  if (!source.length) return;
  const target = backward ? future : past;
  target.push(clone(project));
  project = source.pop();
  timelineCache = null;
  resetTransport(false);
  clampSelection();
  writeDraft();
  render();
}

function setTab(next) {
  if (tab === next) return;
  stopAuditions();
  tab = next;
  if (next === 'sequence' && currentFrame?.patternIndex != null && followMode) patternIndex = currentFrame.patternIndex;
  lastPlayingRow = null;
  if (tab !== 'sequence') noteEdit = false;
  selected = 0;
  chartStart = 0;
  chartOffset = 0;
  compareIndex = null;
  $('grid-scroll').scrollTop = 0;
  render();
  if (tab === 'macro') $('piano-audition')?.focus({preventScroll:true});
}

function selectItem(index) {
  if (tab === 'sequence') { resetTransport(false); timelineCache = null; } else stopAuditions();
  if (tab === 'sequence') patternIndex = index;
  else macroIndex = index;
  selected = 0;
  chartStart = 0;
  chartOffset = 0;
  $('grid-scroll').scrollTop = 0;
  clampSelection();
  render();
  if (tab === 'macro') $('piano-audition')?.focus({preventScroll:true});
}

function changeBank(copy) {
  const items = bankItems();
  if (items.length >= MAX_BANK) return note('This bank is full (256 entries).');
  const index = items.length;
  const label = tab === 'sequence' ? 'Pattern ' + digits(index + 1, 2) : 'Macro ' + digits(index, 2);
  const source = items[itemIndex()];
  const entry = copy
    ? {...clone(source), name: source.name.slice(0, 74) + ' copy'}
    : tab === 'sequence' ? blankPattern(label, source.rows.length,VOICES.length) : blankMacro(label, source.loopend);
  const previous = itemIndex();
  if (tab === 'sequence') resetTransport(false); else stopAuditions();
  update(() => {
    items.push(entry);
    if (tab === 'sequence') {
      patternIndex = index;
      if (project.songOrder.length < MAX_SONG_ORDER) project.songOrder.push(index);
    } else macroIndex = index;
    compareIndex = copy && !songMode() ? previous : null;
    selected = 0;
    chartStart = 0;
    chartOffset = 0;
    $('grid-scroll').scrollTop = 0;
  });
}

function renderControls() {
  const items = bankItems();
  const current = items[itemIndex()];
  const seq = tab === 'sequence';
  const itemName = seq ? 'pattern' : 'macro';
  const numberBound=(id,label,value,title)=>`<div class="bound-control"><label for="${id}">${label}</label><div class="bound-stepper"><input id="${id}" type="text" inputmode="numeric" value="${value}" title="${title}" maxlength="3"><div class="bound-arrows"><button type="button" data-bound="${id}" data-delta="1" aria-label="Increase ${label.toLowerCase()}" title="Increase ${label.toLowerCase()}">▴</button><button type="button" data-bound="${id}" data-delta="-1" aria-label="Decrease ${label.toLowerCase()}" title="Decrease ${label.toLowerCase()}">▾</button></div></div></div>`;
  $('editor-controls').innerHTML = `
    <div class="bank">
      <select id="bank" class="field-control" aria-label="${itemName}"><option value="" disabled>${seq ? 'Pattern' : 'Macro'}</option>${items.map((entry, i) => `
        <option value="${i}" ${i === itemIndex() ? 'selected' : ''}>${seq ? 'P' + digits(i + 1, 2) : macroId(i)} · ${escape(entry.name)}</option>`).join('')}</select>
      <button id="new-item" class="icon subtle" aria-label="New ${itemName}" title="New ${itemName}">${icon('plus')}</button>
      <button id="copy-item" class="icon subtle" aria-label="Duplicate ${itemName}" title="Duplicate ${itemName}">${icon('copy')}</button>
      <button id="rename-item" class="icon subtle" aria-label="Rename ${itemName}" title="Rename ${itemName}">${icon('edit')}</button>
    </div>
    ${!seq ? `<div class="macro-rate-control"><span>Rate</span><div class="rate-segments" id="macro-rate" role="group" aria-label="Macro rate" title="Engine ticks per macro step">${[...MACRO_RATES].reverse().map(r=>`<button type="button" data-rate="${r}" aria-pressed="${macroRate(current)===r}" title="One macro step every ${1/r} engine tick${r===1?'':'s'}">1/${1/r}</button>`).join('')}</div></div>` : ''}
    <div class="bounds">
      ${seq ? numberBound('length','Length',current.rows.length,'Pattern length in rows') : ''}

      ${numberBound('loopstart','Loop start',current.loopstart,'First step of loop, inclusive')}
      ${numberBound('loopend','Loop end',current.loopend,'End of loop, exclusive')}
      ${seq ? `<button id="loop" class="icon" aria-label="Loop sequence" title="Loop sequence" aria-pressed="${current.loop}">${icon('loop')}</button>` : ''}
    </div>`;
  $('bank').addEventListener('change', event => selectItem(Number(event.target.value)));
  $('new-item').addEventListener('click', () => changeBank(false));
  $('copy-item').addEventListener('click', () => changeBank(true));
  $('rename-item').addEventListener('click', () => {const entry=bankItems()[itemIndex()];rename('Rename '+itemName,entry.name,name=>{if(name!==entry.name)update(()=>{entry.name=name;});});});
  for (const field of seq ? ['length', 'loopstart', 'loopend'] : ['loopstart', 'loopend']) {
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
  if (seq) renderSongControls(); else renderMacroBank();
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
    <div class="dialog-actions"><button id="append-macro-bank" class="button play" ${data.macros.length+project.macros.length>MAX_BANK?'disabled':''}>Append bank</button><button id="replace-macro-bank" class="button">Replace bank</button></div>`);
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
    <span class="song-position">${macroId(macroIndex)} · ${project.macros.length} macros</span>
    <div class="song-order-editor">
      <div class="order-strip" id="macro-bank-strip" role="group" aria-label="Available macros" title="Drag onto a macro to swap, or between macros to reorder. All song references follow.">
        ${project.macros.map((macro,i)=>`<button type="button" class="order-cell macro-bank-cell" draggable="false" data-macro-index="${i}" style="--order-hue:${orderHue(i).toFixed(1)}" title="${macroId(i)} · ${escape(macro.name)}" aria-label="${macroId(i)} · ${escape(macro.name)}" aria-pressed="${i===macroIndex}" tabindex="${i===macroIndex?0:-1}"><span>${macroId(i)}</span><small>${macro.loopend} stp</small></button>`).join('')}
      </div>
      <div class="macro-bank-actions"></div>
      <div class="macro-tools" aria-label="Macro bank tools">
        <div class="macro-tool-group"><button class="button" id="copy-current-macro">Copy macro</button><button class="button" id="paste-current-macro">Paste macro</button><button class="button" id="delete-current-macro" ${project.macros.length<=1?'disabled':''}>Delete</button><button class="button" id="macro-move-left" title="Move selected macro left" ${macroIndex===0?'disabled':''}>‹</button><button class="button" id="macro-move-right" title="Move selected macro right" ${macroIndex===project.macros.length-1?'disabled':''}>›</button><button class="button" id="macro-swap" ${project.macros.length<2?'disabled':''}>Swap…</button></div>
        <div class="macro-tool-group"><button class="button" id="copy-macro-bank">Copy bank</button><button class="button" id="paste-macro-bank">Paste bank</button><button class="button" id="export-macro-bank">Export bank</button><button class="button" id="import-macro-bank">Import bank</button></div>
      </div>
    </div>`;
  bar.querySelector('.macro-bank-actions').append(bank);
  const strip = $('macro-bank-strip');
  $('copy-current-macro').onclick=()=>copyMacroData('macro');
  $('paste-current-macro').onclick=()=>pasteMacroData('macro');
  $('delete-current-macro').onclick=deleteCurrentMacro;
  $('macro-move-left').onclick=()=>moveMacroEntry(macroIndex,macroIndex-1,'swap');
  $('macro-move-right').onclick=()=>moveMacroEntry(macroIndex,macroIndex+1,'swap');
  $('macro-swap').onclick=swapCurrentMacro;
  $('copy-macro-bank').onclick=()=>copyMacroData('bank');
  $('paste-macro-bank').onclick=()=>pasteMacroData('bank');
  $('export-macro-bank').onclick=()=>download(JSON.stringify(bankPayload(project),null,2)+'\n','-macros.json','application/json');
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
  <button id="song-loop" class="button" aria-pressed="${project.songLoop}" title="Loop the entire song">${project.songLoop ? 'Loop song' : 'Once'}</button>
  <label class="tempo-control">Tempo <input id="tempo" inputmode="numeric" type="text" value="${project.tempo}" maxlength="3" title="150 = integer frames per row; other values change sequence tempo only"></label>
  <div class="arrangement-speed" aria-label="Sequence speed">
    <span class="speed-label">Speed <small>frames/row</small></span>
    <div class="speed-buttons">
      <button id="speed-minus" class="icon" type="button" aria-label="Decrease frames per row" title="Fewer frames per row (faster)">−</button>
      <input id="speed-value" type="text" inputmode="numeric" maxlength="3" value="${project.framesPerRow}" aria-label="Frames per row" title="Speed: 1–256 frames per row">
      <button id="speed-plus" class="icon" type="button" aria-label="Increase frames per row" title="More frames per row (slower)">+</button>
    </div>
  </div>
  <label class="voice-count-control">Voices <select id="voice-count" class="field-control" aria-label="Voice count">${Array.from({length:MAX_VOICES},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===VOICES.length?'selected':'')+'>'+(i+1)+'</option>').join('')}</select></label>
  <span id="song-position" class="song-position"></span>
  <div id="song-order-editor" class="song-order-editor">${orderEditorMarkup()}</div>`;
  $('play-song').addEventListener('click', () => setPlayMode('song'));
  $('play-pattern').addEventListener('click', () => setPlayMode('pattern'));
  $('song-order').addEventListener('click', () => revealOrderCell(selectedSongOrderIndex(), true));
  bindOrderEditor();
  $('voice-count').addEventListener('change',e=>changeVoiceCount(Number(e.target.value)));
  $('speed-minus').addEventListener('click', () => adjustSpeed(-1));
  $('speed-plus').addEventListener('click', () => adjustSpeed(1));
  $('speed-value').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});
  $('speed-value').addEventListener('change',e=>{
    const speed=integer(e.target.value.trim());
    if(!inRange(speed,1,MAX_FRAMES_PER_ROW)){
      e.target.value=project.framesPerRow;return note('Speed must be 1–'+MAX_FRAMES_PER_ROW+' frames per row.');
    }
    setSpeed(speed);
  });
  $('song-loop').disabled = !transportSongMode();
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
    ${project.songOrder.map((pattern,i)=>`<button type="button" class="order-cell" data-order-index="${i}" draggable="true" style="--order-hue:${orderHue(pattern).toFixed(1)}" title="Order ${i+1} · ${patternId(pattern)} · ${escape(project.patterns[pattern].name)}" aria-label="Occurrence ${i+1}, ${patternId(pattern)}, ${escape(project.patterns[pattern].name)}" aria-pressed="${i===selectedIndex}" tabindex="${i===Math.max(0,selectedIndex)?0:-1}"><span>${patternId(pattern).slice(1)}</span><small>${i+1}</small></button>`).join('')}
  </div>
  <div class="order-actions" aria-label="Edit song order">
    <select id="order-pattern" class="field-control" aria-label="Pattern to insert or replace" title="Choose pattern for Insert or Replace">
      ${project.patterns.map((p,i)=>`<option value="${i}" ${i===pick?'selected':''}>${patternId(i)} · ${escape(p.name)}</option>`).join('')}
    </select>
    <button type="button" id="order-insert" class="button" title="Insert chosen pattern after selection">+ Insert</button>
    <button type="button" id="order-replace" class="button" title="Replace selected occurrence with chosen pattern">Replace</button>
    <button type="button" id="order-copy" class="icon" aria-label="Duplicate occurrence" title="Duplicate selected occurrence">${icon('copy')}</button>
    <button type="button" id="order-left" class="icon order-arrow" aria-label="Move occurrence left" title="Move occurrence left">‹</button>
    <button type="button" id="order-right" class="icon order-arrow" aria-label="Move occurrence right" title="Move occurrence right">›</button>
    <button type="button" id="order-remove" class="icon order-remove" aria-label="Remove occurrence" title="Remove occurrence">×</button>
    <button type="button" id="order-all" class="button" title="Use every pattern once, in bank order">All</button>
  </div>`;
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
  revealOrderCell(index,focus);
}

function syncOrderActions() {
  const index = selectedSongOrderIndex();
  const picker = $('order-pattern');
  if(!picker) return;
  const valid = index >= 0;
  $('order-insert').disabled = project.songOrder.length >= MAX_SONG_ORDER;
  $('order-copy').disabled = !valid || project.songOrder.length >= MAX_SONG_ORDER;
  $('order-replace').disabled = !valid || project.songOrder[index] === Number(picker.value);
  $('order-left').disabled = !valid || index === 0;
  $('order-right').disabled = !valid || index === project.songOrder.length - 1;
  $('order-remove').disabled = !valid || project.songOrder.length <= 1;
}

function applyOrderEdit(action, value, source=selectedSongOrderIndex()) {
  if((action==='insert' || action==='replace') && !inRange(value,0,project.patterns.length-1)) return;
  const all = action === 'all' ? defaultSongOrder(project.patterns) : null;
  const changed = all
    ? (all.length===project.songOrder.length && all.every((v,i)=>v===project.songOrder[i]) ? null : {order:all,selection:Math.min(patternIndex,all.length-1)})
    : editOrder(project.songOrder,source,action,value);
  if(!changed) return;
  // The order can invalidate playback's current position; reset it atomically
  // with the metadata edit. Undo/redo and saved drafts use the standard path.
  resetTransport(false);
  update(() => {
    project.songOrder = changed.order;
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
}

function bindOrderEditor() {
  const strip = $('song-order-strip'), picker = $('order-pattern');
  if(!strip || !picker) return;
  strip.scrollLeft = orderScrollLeft;
  const index = selectedSongOrderIndex();
  if(!playing) revealOrderCell(index);
  picker.addEventListener('change',syncOrderActions);
  $('order-insert').addEventListener('click',()=>applyOrderEdit('insert',Number(picker.value)));
  $('order-replace').addEventListener('click',()=>applyOrderEdit('replace',Number(picker.value)));
  $('order-copy').addEventListener('click',()=>applyOrderEdit('duplicate'));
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
  syncOrderActions();
}

function boundRange(key,current=bankItems()[itemIndex()]) {
  const max=tab==='sequence'?current.rows.length:STEPS;
  return key==='loopstart'?[0,current.loopend-1]:key==='loopend'?[current.loopstart+1,max]:[1,STEPS];
}
function syncBoundSteppers() {
  const current=bankItems()[itemIndex()];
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
  const max = seq ? current.rows.length : STEPS;
  const old = key === 'length' ? max : current[key];
  const bounds = boundRange(key,current);
  if (!inRange(value, ...bounds)) {
    input.value = old;
    note('Enter a value from ' + bounds[0] + ' to ' + bounds[1] + '.');
    return;
  }
  if (value === old) return;
  if (seq) resetTransport(false); else stopAuditions();
  update(() => {
    if (key !== 'length') {
      current[key] = value;
      return;
    }
    const followedEnd = current.loopend === max;
    while (current.rows.length < value) current.rows.push(Array(VOICES.length).fill(null));
    current.rows.length = value;
    current.loopend = followedEnd ? value : Math.min(current.loopend, value);
    current.loopstart = Math.min(current.loopstart, current.loopend - 1);
  }, false);
  if ($('length')) $('length').value = current.rows.length;
  $('loopstart').value = current.loopstart;
  $('loopend').value = current.loopend;
  syncBoundSteppers();
  renderGrid();
  renderEditorFooter();
}

function renderEditorFooter() {
  const current = bankItems()[itemIndex()];
  $('editor-footer').innerHTML = tab === 'sequence'
    ? `<span>${current.rows.length} rows <span class="footer-dot">·</span> Empty note continues · pitch-only changes base</span>`
    : `<span>${current.loopend} / 256 steps <span class="footer-dot">·</span> ${Number((engineHz(project)*macroRate(current)).toFixed(5))} steps/s <span class="footer-dot">·</span> Duty 0 mutes</span><button id="piano-audition" class="button" title="Focus polyphonic keyboard audition">Piano keys</button><div class="base-preview"><label>Preview base<input id="preview-base" type="text" value="${pitchLabel(base)}" aria-label="Preview base pitch"></label></div>`;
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
  updateInspect();
}

function updateNoteEditButton() {
  const button = $('note-edit');
  button.hidden = tab !== 'sequence';
  $('follow-mode').hidden = tab !== 'sequence';
  $('follow-mode').setAttribute('aria-pressed', String(followMode));
  button.setAttribute('aria-pressed', String(noteEdit));
  button.textContent = 'Edit mode: ' + (noteEdit ? 'On' : 'Off');
  $('tracker').classList.toggle('note-editing', noteEdit && tab === 'sequence');
}

function focusPitch(row, voice) {
  focusSequenceCell(row, voice, 'base');
}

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
    <label>Release <select id="release-macro" class="field-control" aria-label="Release macro"><option value="">None / mute</option>${releaseOptions}</select></label>
    ${tab === 'macro' ? '<label>Preview voice <select id="preview-voice" class="field-control" aria-label="Preview voice">' + VOICES.map((_,i)=>'<option value="'+i+'">Voice '+(i+1)+'</option>').join('') + '</select></label>' : ''}
    </div><div class="note-actions">
    <button id="new-release" class="button" title="Create and pair a new release macro">+ Release</button>
    ${tab === 'sequence' ? '<button id="macro-keys" class="button" title="Configure macro key assignments">Keys</button>' : ''}
    ${tab === 'sequence' ? '<button id="auto-macro" class="button" aria-pressed="' + project.autoMacro + '">Auto Macro</button>' : ''}
    </div>
    `;
  if ($('entry-macro')) {
    $('inspect-macro').addEventListener('click', () => {
      const trigger = currentPattern().rows[selected]?.[selectedVoice];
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
  $('release-macro').value = selectedMacro.releaseMacro == null ? '' : String(selectedMacro.releaseMacro);
  $('release-macro').addEventListener('change', e => {
    const choice = e.target.value === '' ? null : Number(e.target.value);
    stopAuditions();
    update(() => {selectedMacro.releaseMacro = choice;}, false);
    renderNoteOptions();
    if (noteEdit && tab === 'sequence') focusPitch(selected, selectedVoice);
  });
  $('new-release').disabled = project.macros.length >= MAX_BANK;
  $('new-release').addEventListener('click', () => {
    if (project.macros.length >= MAX_BANK) return;
    stopAuditions();
    const index = project.macros.length;
    update(() => {
      project.macros.push(releasePreset(selectedMacro.name.slice(0, 70) + ' release'));
      selectedMacro.releaseMacro = index;
    }, false);
    if (tab === 'macro') render(); else renderNoteOptions();
    if (noteEdit && tab === 'sequence') focusPitch(selected, selectedVoice);
    note('Paired ' + macroId(index) + ' as a one-shot release macro.');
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
  updateAuditionStatus();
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
  if(!inRange(row,0,activeGridCount()-1))return;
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
    const existing=currentPattern().rows[row][voice];
    const next=editSequenceCell(existing,'macro',index);
    if (existing?.macro !== index) update(()=>{currentPattern().rows[row][voice]=next;},false);
    syncRow(row,voice); for (const cell of playingRow(row).querySelectorAll('[data-voice="'+voice+'"]')) cell.defaultValue=cell.value;
    focusSequenceCell(Math.min(row+1,rowCount()-1),voice,'macro');
  }
}

function toggleNoteEdit() {
  if (tab !== 'sequence') return;
  noteEdit = !noteEdit;
  updateNoteEditButton();
  if (!noteEdit) stopAuditions();
  if (noteEdit) {
    focusPitch(selected, selectedVoice);
    note('Edit mode: hold piano keys to audition the selected macro; release plays its paired macro.');
  }
}

function enterPianoNote(row, voice, pitch) {
  const old = currentPattern().rows[row][voice];
  const next = pitch === null ? editSequenceCell(old,'base',null) : noteCell(old, pitch, macroIndex, project.autoMacro);
  if (old?.base !== next?.base || old?.macro !== next?.macro) {
    update(() => {currentPattern().rows[row][voice] = next;}, false);
  }
  syncRow(row, voice);
  for (const cell of playingRow(row).querySelectorAll('[data-voice="' + voice + '"]')) {
    if (cell.matches('.cell-input')) cell.defaultValue = cell.value;
  }
  updateInspect();
  focusPitch(pitch === null ? row : Math.min(row + 1, rowCount() - 1), voice);
}

function updateInspect() {
  const button = $('inspect-macro');
  if (!button) return;
  const trigger = currentPattern().rows[selected]?.[selectedVoice];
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
      this.firstChild.data=next||SEQUENCE_PLACEHOLDER[this.dataset.field];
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
  return '<td class="cell-input empty'+(field==='volume'?' voice-end':'')+'" role="gridcell" aria-readonly="true" tabindex="-1" data-row="0" data-field="'+field+'" data-voice="'+voice+'">'+SEQUENCE_PLACEHOLDER[field]+'</td>';
}

function inputCell(row, field, value, voice = 0) {
  const seq = tab === 'sequence';
  const label = (seq ? 'Voice ' + (voice + 1) + ', ' : '') + field + ', step ' + row;
  const pitch = field === 'base' || field === 'pitch';
  const help = field === "noise" ? 'title="0 = PWM, 1–255 = independent LFSR frequency"' : "";
  const placeholder = field === 'base' ? '···' : seq && field === 'volume' ? '·' : '··';
  return `<input class="cell-input" data-row="${row}" data-field="${field}" data-voice="${voice}" ${seq ? 'readonly inputmode="none"' : ''} ${seq || pitch ? '' : 'inputmode="numeric"'}
    aria-label="${label}" ${help} autocomplete="off" spellcheck="false" maxlength="8" placeholder="${placeholder}" value="${value}">`;
}

function makeGridRow() {
  const seq = tab === 'sequence';
  const node = document.createElement('tr');
  node.dataset.poolSlot=String(++gridPoolSerial);
  let body = '<th scope="row"><button class="row-select" data-row="0">000</button></th>';
  if(seq) {
    for(let voice=0;voice<VOICES.length;voice++){
      body += sequenceCell('base',voice)+sequenceCell('macro',voice)+sequenceCell('volume',voice);
    }
  } else {
    body += '<td><button class="mode" data-row="0" data-field="mode">ABS</button></td>'
      + '<td>'+inputCell(0,'pitch',0)+'</td>'
      + '<td><div class="macro-duty">'+inputCell(0,'duty',0)+'<span class="duty-meter"><i></i></span></div></td>'
      + '<td>'+inputCell(0,'volume',0)+'</td>'
      + '<td>'+inputCell(0,'noise',0)+'</td>';
  }
  node.innerHTML=body;
  if(seq)for(const cell of node.querySelectorAll('.cell-input')){
    cell.cellValue=cell.defaultValue='';
    Object.defineProperties(cell,sequenceCellProperties);
  }
  gridRowParts.set(node,{
    step:node.querySelector('.row-select'),
    inputs:[...node.querySelectorAll('.cell-input')],
    mode:node.querySelector('.mode'),
    duty:node.querySelector('.duty-meter i')
  });
  return node;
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
  if(changed){gridRange=null;markerGeometry=null;}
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
  const label=boundary?patternId(patternIndex):formatStepNumber(row);
  setText(step,label);setAttr(step,'aria-label',(active?'Inspect step ':'Neighbor '+patternId(patternIndex)+' step ')+row);
  setValue(step,'disabled',!active);setValue(step,'tabIndex',active?0:-1);
  if(active)setAttr(step,'data-row',rowKey);else step.removeAttribute('data-row');
  for(const input of inputs){
    if(active)setAttr(input,'data-row',rowKey);else input.removeAttribute('data-row');
    setValue(input,'disabled',!active);setValue(input,'tabIndex',active?0:-1);
    const {field,voice}=input.dataset;
    setAttr(input,'aria-label',(active?'':'Neighbor '+patternId(patternIndex)+' · ')+(seq?'Voice '+(Number(voice)+1)+', ':'')+field+', step '+row);
  }
  if(mode){setAttr(mode,'data-row',rowKey);setAttr(mode,'aria-label','Toggle pitch mode, step '+row);}
  const cls=(row%4===0?'stripe ':'')+(active&&row===selected?'selected ':'')+(active&&row===lastPlayingRow?'playing ':'')
    +(looping&&row===entry.loopstart?'loop-start ':'')+(looping&&row===entry.loopend-1?'loop-last ':'')
    +(active?'':'neighbor-row ')+(boundary?'occurrence-boundary':'');
  setValue(node,'className',cls.trim());
  // A prefetched row already has its correct values; promotion updates only
  // editability/selection, not the twelve cells of the neighboring sequence.
  if(!force&&parts.boundEntry===entry&&parts.boundRow===row)return;
  parts.boundEntry=entry;parts.boundRow=row;
  function assign(input,value){
    value=String(value);
    setValue(input,'defaultValue',value);
    setValue(input,'value',value);
  }
  if(seq){
    for(let voice=0;voice<VOICES.length;voice++){
      const trigger=entry.rows[row][voice],col=voice*3;
      assign(inputs[col],trigger?.base!=null?trackerPitchLabel(trigger.base):'');
      assign(inputs[col+1],trigger?.macro!=null?digits(trigger.macro,2):'');
      assign(inputs[col+2],hexVolume(trigger?.volume));
    }
  }else{
    const relative=entry.relative[row];
    setText(mode,relative?'REL':'ABS');
    setAttr(mode,'data-relative',relative);
    assign(inputs[0],relative?signed(entry.pitches[row]):entry.pitches[row]);
    assign(inputs[1],entry.duties[row]);
    assign(inputs[2],entry.volumes[row]);
    assign(inputs[3],entry.noiseFreq?.[row]??0);
    setAttr(inputs[3], "title", entry.noiseFreq?.[row] ? noiseFrequency(entry.noiseFreq[row]).toFixed(1)+" Hz LFSR clock" : "0 = PWM only; 1–255 = 16 Hz–16 kHz");
    setStyle(duty,'--duty',entry.duties[row]/2.55+'%');
  }
}

function refreshGridGeometry() {
  const box=$('grid-scroll'),header=$('tracker').tHead;
  gridViewportHeight=Math.max(stepHeight,box.clientHeight-(header?.offsetHeight||0));
}

function gridMarkerTop(row) {
  return rowTop(activeGridIndex(row),stepHeight,gridFollowPad,$('grid-scroll').scrollTop);
}

let gridRowOffset=null;
// The header keeps the real table column widths. Copy them to the sequence rows.
function alignGridColumns(){
  const table=$('tracker'),head=table.tHead;
  if(tab!=='sequence'||!head)return;
  const cells=[head.rows[0].cells[0],...head.rows[1].cells];
  setText(gridColumnRule,'#tracker-rows > tr{grid-template-columns:'+cells.map(cell=>cell.getBoundingClientRect().width+'px').join(' ')
    +'}#tracker-rows{--head-height:'+head.offsetHeight+'px}');
}

function updateGridWindow(force=false,scrollOverride=null) {
  if(gridUpdating||!gridEntry||!$('tracker-rows'))return;
  const box=$('grid-scroll'),body=$('tracker-rows'),base=gridSpanStart(),count=gridSpanCount();
  const range=windowRows(count,stepHeight,gridFollowPad,scrollOverride??box.scrollTop,gridViewportHeight,force?null:gridRange);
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
      const offset=range.start*stepHeight+'px';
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
    for(const [id,n] of [['grid-before',grouped?count:range.start],['grid-after',grouped?0:count-range.end]]){
      const spacer=$(id),height=n*stepHeight;
      setValue(spacer,'hidden',!height);setStyle(spacer,'--virtual-height',height+'px');
    }
    if(gridPool.length>4)gridPool.length=4;
    gridRange=range;
    if(scrollOverride!==null&&box.scrollTop!==scrollOverride)box.scrollTop=scrollOverride;
  } finally {gridUpdating=false;}
}

function renderGrid(force=true) {
  const seq = tab === 'sequence';
  const entry = bankItems()[itemIndex()];
  const table = $('tracker');
  table.className = 'tracker' + (seq ? (noteEdit ? ' note-editing' : '') : ' macro');
  table.setAttribute('aria-label', seq ? 'Sequence trigger spreadsheet' : 'Macro step spreadsheet');

  const modeKey=tab+(seq?':'+VOICES.length:'');
  if(gridMode!==modeKey){
  const head = seq
    ? '<tr><th rowspan="2" scope="col" title="Step index (hexadecimal)">Step</th>' + VOICES.map((_, voice) =>
        '<th colspan="3" scope="colgroup" class="voice-head" style="' + voiceStyle(voice) + '"><button class="voice-toggle" data-header-voice="' + voice + '" aria-pressed="false">Voice ' + (voice + 1) + '</button></th>').join('')
      + '</tr><tr>' + VOICES.map(() => '<th scope="col" class="sub-head" title="Base pitch">Note</th><th scope="col" class="sub-head" title="Macro / sound effect">SFX</th><th scope="col" class="sub-head voice-end" title="Inline volume 0–F">V</th>').join('') + '</tr>'
    : '<tr><th scope="col" class="voice-head" title="Step index (hexadecimal)">Step</th><th scope="col">Mode</th><th scope="col">Pitch byte</th><th scope="col">Duty</th><th scope="col">Volume</th><th scope="col" title="LFSR clock; zero disables the noise gate">Noise</th></tr>'
      + '<tr><th scope="col" class="sub-head">Index</th><th scope="col" class="sub-head">ABS / REL</th><th scope="col" class="sub-head">¼ semitone</th><th scope="col" class="sub-head">0–255</th><th scope="col" class="sub-head">0–255</th><th scope="col" class="sub-head">0–255</th></tr>';
  const columns = '<col style="width:' + (seq ? '38' : '62') + 'px">' + (seq ? Array(VOICES.length).fill('<col class="note-col"><col class="sfx-col"><col class="vol-col">').join('') : '<col><col><col><col><col>');
  const spacer = seq ? '<tbody class="follow-spacer" aria-hidden="true"><tr><td colspan="'+(1+3*VOICES.length)+'"></td></tr></tbody>' : '';

    const virtual=(id)=>'<tbody class="virtual-spacer" id="'+id+'" aria-hidden="true" hidden><tr><td colspan="'+(seq?1+3*VOICES.length:6)+'"></td></tr></tbody>';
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
}

function playingRow(row) {
  return gridRows.get(activeGridKey(row));
}

function keepRowVisible(row) {
  if(!inRange(row,0,activeGridCount()-1))return;
  const box=$('grid-scroll');
  const target=ensureVisibleScroll(activeGridIndex(row),stepHeight,gridFollowPad,box.scrollTop,gridViewportHeight);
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
    const target=centerScroll(activeGridIndex(currentFrame.row),stepHeight,gridFollowPad,gridViewportHeight);
    updateGridWindow(force,target);
  }else if(wasActive&&!active){
    updateGridWindow(force,ensureVisibleScroll(selected,stepHeight,0,box.scrollTop,gridViewportHeight));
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
  const scroll=centerScroll(activeGridIndex(row),stepHeight,gridFollowPad,gridViewportHeight);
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
  requestPlot();
}

function specifyCell(row, field, voice, text) {
  if (tab === 'sequence') {
    const existing = currentPattern().rows[row][voice];
    if (text === '' || /^(?:-+|[·.]+)$/.test(text)) return {existing,next:editSequenceCell(existing,field,null)};
    if (field === 'base') {
      const pitch = parsePitch(text);
      if (pitch === null) throw new Error('Pitch must be a byte (0–255) or a note such as C-4+1.');
      return {existing, next: noteCell(existing, pitch, macroIndex, project.autoMacro)};
    }
    if (field === 'volume') return {existing,next:editSequenceCell(existing,field,parseInlineVolume(text))};
    const value=integer(text.replace(/^m/i,''));
    if (!inRange(value,0,project.macros.length-1)) throw new Error('Choose an existing macro.');
    return {existing,next:editSequenceCell(existing,field,value)};
  }
  const relative = currentMacro().relative[row];
  const value = integer(text.replace(/^\+/, ''));
  if (field !== 'pitch' && !inRange(value, 0, 255)) throw new Error('Duty, volume and noise must be integers from 0 to 255.');
  const stored = field === 'pitch' ? macroPitchByte(value,relative) : value;
  if (stored === null) throw new Error('Enter a pitch byte from 0 to 255 or a signed REL offset from −128 to +127.');
  return {existing: field === 'noise' ? (currentMacro().noiseFreq?.[row]??0) : field === 'volume' ? currentMacro().volumes[row] : field === 'duty' ? currentMacro().duties[row] : currentMacro().pitches[row], next: stored};
}

function syncRow(row, voice) {
  const node = playingRow(row);
  if (!node) return;
  if (tab === 'sequence') {
    const trigger = currentPattern().rows[row][voice];
    node.querySelector('[data-voice="' + voice + '"][data-field="base"]').value = trigger?.base != null ? trackerPitchLabel(trigger.base) : '';
    node.querySelector('[data-voice="' + voice + '"][data-field="macro"]').value = trigger?.macro != null ? digits(trigger.macro, 2) : '';
    node.querySelector('[data-voice="' + voice + '"][data-field="volume"]').value = hexVolume(trigger?.volume);
  } else {
    const macro = currentMacro();
    const mode = node.querySelector('.mode');
    mode.textContent = macro.relative[row] ? 'REL' : 'ABS';
    mode.dataset.relative = macro.relative[row];
    node.querySelector('[data-field=pitch]').value = macro.relative[row] ? signed(macro.pitches[row]) : macro.pitches[row];
    node.querySelector('[data-field=duty]').value = macro.duties[row];
    node.querySelector('[data-field=volume]').value = macro.volumes[row];
    const noise=node.querySelector('[data-field=noise]');
    noise.value=macro.noiseFreq?.[row]??0;noise.title=Number(noise.value)?noiseFrequency(Number(noise.value)).toFixed(1)+' Hz LFSR clock':'0 = PWM only; 1–255 = 16 Hz–16 kHz';
    node.querySelector('.duty-meter i').style.setProperty('--duty', macro.duties[row] / 2.55 + '%');
  }
}

function commitCell(input) {
  const {field} = input.dataset;
  const row = Number(input.dataset.row);
  const voice = Number(input.dataset.voice);
  if (input.defaultValue === input.value) return;
  try {
    const {existing, next} = specifyCell(row, field, voice, input.value.trim());
    const identical = tab === 'sequence'
      ? existing?.base === next?.base && existing?.macro === next?.macro && existing?.volume === next?.volume
      : existing === next;
    if (!identical) {
      update(() => {
        if (tab === 'sequence') currentPattern().rows[row][voice] = next;
        else if (field === 'pitch') currentMacro().pitches[row] = next;
        else if(field === 'duty') currentMacro().duties[row] = next;
        else if(field === 'noise') (currentMacro().noiseFreq??=Array(STEPS).fill(0))[row]=next;
        else currentMacro().volumes[row] = next;
      }, false);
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
  const offset = tab === 'sequence' ? voiceStart * 3 + seqFields.indexOf(input.dataset.field) : macroFields.indexOf(input.dataset.field);
  const seq = tab === 'sequence';
  const entry = bankItems()[itemIndex()];
  const staged = clone(entry);
  try {
    for (let y = 0; y < lines.length; y++) {
      const row = start + y;
      if (row >= rowCount() || offset + lines[y].length > (seq ? VOICES.length*3 : 4)) throw new Error('The pasted cells do not fit in this sheet.');
      for (let x = 0; x < lines[y].length; x++) {
        const column = offset + x;
        const value = lines[y][x].trim();
        if (seq) {
          const voice = Math.floor(column / 3), field=seqFields[column%3];
          const existing=staged.rows[row][voice];
          const empty=value === '' || /^(?:-+|[·.]+)$/.test(value);
          let parsed=null;
          if(!empty) {
            if(field==='base') {parsed=parsePitch(value);if(parsed===null)throw new Error('Invalid pitch in pasted row '+row+'.');}
            else if(field==='volume') parsed=parseInlineVolume(value);
            else {parsed=integer(value.replace(/^m/i,''));if(!inRange(parsed,0,project.macros.length-1))throw new Error('Unknown macro in pasted row '+row+'.');}
          }
          staged.rows[row][voice]=editSequenceCell(existing,field,parsed);
        } else {
          const field = macroFields[column];
          const {next} = specifyCell(row, field, 0, value);
          if(field==='noise') (staged.noiseFreq??=Array(STEPS).fill(0))[row]=next;
          else staged[field === 'pitch' ? 'pitches' : field === 'duty' ? 'duties' : 'volumes'][row] = next;
        }
      }
    }
    update(() => { Object.assign(entry, staged); }, false);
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
  const apply=()=>{resetTransport(false);update(()=>resizeProjectVoices(project,count));note('Voice count: '+count);};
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
    sequenceDestination=undefined;voiceBuses=[];voiceAnalysers=[];previewBus=undefined;previewAnalyser=undefined;
    VOICES=voiceLabels(count);
    for(let i=count;i<MAX_VOICES;i++)mutedVoices[i]=false;
    if(soloedVoice>=count)soloedVoice=null;
    selectedVoice=Math.min(selectedVoice,count-1);
    clock=newClock(count);compareClock=newClock(count);currentFrame=null;meterFrame=null;
    frames=[];compareFrames=[];invalidateRainTiles();prepareScopes();
    if(count>4){unifiedRain=true;try{localStorage.setItem('esp32-macro-tracker-unified','true');}catch{}} // first expanded view
  }
  const workspace=$('workspace-pane');
  workspace.style.setProperty('--voice-count',String(count));
  workspace.classList.toggle('wide-voices',count>4);
  workspace.dataset.tab=tab;
  panelSplitter?.refresh();
  $('tracker').style.setProperty('--voice-count',String(count));
  $('tracker-brand-subtitle').textContent=count+'-voice PWM sequencer';
  $('voice-scope-panel').setAttribute('aria-label',count+' individual voice oscilloscopes');
  updateRainWidth();
}
function updateRainWidth(){
  const wide=VOICES.length>4&&!unifiedRain;
  $('rain-content').style.minWidth=wide?(chartGutter+VOICES.length*86)+'px':'';
  $('rain-scroll').classList.toggle('wide-rain',wide);
}
function render() {
  refreshNoiseMode();
  syncVoiceLayout();
  $('project-name').textContent = project.name;
  $('project-name').title = project.name;
  const subtitle = project.subtitle ?? (project.artist ? 'By ' + project.artist : '');
  $('project-subtitle').textContent = subtitle;
  $('project-subtitle').hidden = !subtitle;
  for (const name of ['sequence', 'macro']) {
    const button = $('tab-' + name);
    button.setAttribute('aria-selected', tab === name);
    button.tabIndex = tab === name ? 0 : -1;
  }
  $('workspace-pane').setAttribute('aria-labelledby', 'tab-' + tab);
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
    <select id="pitch-view" class="field-control" aria-label="Rainfall pitch view" title="Smooth: fixed note widths · Smooth-fast: scale cached tiles (widths vary) · Snap: one redraw · 0–255 or Full range: fixed shared pitch axis">
      <option value="smooth" ${rainPitchView==='smooth'?'selected':''}>Smooth</option>
      <option value="smooth-fast" ${rainPitchView==='smooth-fast'?'selected':''}>Smooth-fast</option>
      <option value="snap" ${rainPitchView==='snap'?'selected':''}>Snap</option>
      <option value="byte" ${rainPitchView==='byte'?'selected':''}>0–255</option>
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
    if(!unifiedRain&&fixedPitchView(rainPitchView)){
      rainPitchView='snap';$('pitch-view').value='snap';
      try{localStorage.setItem('esp32-macro-tracker-pitch-view','snap');}catch{}
    }
    $('unify-rain').setAttribute('aria-pressed',String(unifiedRain));$('unify-rain').textContent=unifiedRain?'Unified':'Separate';
    try{localStorage.setItem('esp32-macro-tracker-unified',String(unifiedRain));}catch{}
    rainVisibleCache=null;updateRainWidth();
    requestPlot();
  });
  $('pitch-view').addEventListener('change',event=>{
    const next=event.target.value;
    if(!RAIN_PITCH_VIEWS.includes(next))return;
    rainPitchView=next;
    if(fixedPitchView(next)){
      unifiedRain=true;
      $('unify-rain').setAttribute('aria-pressed','true');$('unify-rain').textContent='Unified';
      try{localStorage.setItem('esp32-macro-tracker-unified','true');}catch{}
    }
    try{localStorage.setItem('esp32-macro-tracker-pitch-view',rainPitchView);}catch{}
    // Only the range cache is invalidated. Existing forecast frames, canvas
    // backing memory, and vertical track positions stay intact.
    rainVisibleCache=null;updateRainWidth();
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
  if (playing || tab !== 'macro' || selectedVoice !== voice) return -1;
  for (let slot = SEQUENCE_AUDITIONS; slot < AUDITION_COUNT; slot++) {
    if (auditionState[slot]) return slot;
  }
  return -1;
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
    if(muted||!old?.duty||old.volume===0)continue;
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
function updateVoiceMeters(shown=meterFrame) {
  const buttons=$('rain-voices').children;
  // Batch geometry reads before any style writes to avoid forced layout per voice.
  const geometry=Array.from(buttons,button=>{const canvas=button.querySelector('.meter-trail');return {canvas,...canvasSize(canvas)};});
  for(let voice=0;voice<buttons.length;voice++){
    const button=buttons[voice], slot=visualAuditionSlot(voice);
    const sample=slot>=0?auditionMeters[slot]:meterFrame?.voices[voice];
    const muted=slot<SEQUENCE_AUDITIONS&&voiceMuted(voice);
    const audible=!muted&&sample?.duty>0&&(sample.volume??255)>0;
    const pitch=sample?.pitch??0;
    const [low,high]=meterScales[unifiedRain?0:voice]??[0,255];
    const position=Math.max(0,Math.min(1,(pitch-low)/(high-low||1)));
    const history=slot>=0?auditionTrails[slot]:currentFrame?frames:[];
    drawMeterTrail(geometry[voice],voice,history,slot<0,low,high,muted);
    setStyle(button,'--pitch-position',(position*100)+'%');
    setStyle(button,'--brightness',audible?rainfallOpacity(sample.volume,sample.duty,rainfallMode):0);
    setStyle(button,'--note-color',rainfallColor(voice,sample?.duty??0,rainfallMode,sample?.macro));
    setStyle(button,'--volume-level',(audible?(sample.volume??255)/255*100:0)+'%');
    setClass(button,'meter-idle',!audible);
    const detail=audible?pitchLabel(pitch)+' · duty '+sample.duty+'/255 · volume '+(sample.volume??255)+'/255':voiceMuted(voice)?'Muted':'Idle';
    const label=(voiceMuted(voice)?'Unmute':'Mute')+' Voice '+(voice+1)+' · '+detail+' · Shift-click to select';
    setAttr(button,'aria-label',label);
    const visible=shown?.voices[voice];
    setValue(button,'title',(voiceMuted(voice)?'Unmute':'Mute')+' voice · '+(visible?VOICES[voice]+' · '+macroId(visible.macro)+' · macro step '+formatStepNumber(visible.step)+' · duty '+visible.duty+' · volume '+(visible.volume??255):VOICES[voice]));
  }
}
function setVoiceHeads() {
  const target = $('rain-voices');
  setClass(target,'unified-meters',unifiedRain);
  if (target.children.length!==VOICES.length) {
    target.innerHTML = VOICES.map((role,v)=>`<button class="rain-voice" data-voice="${v}" style="${voiceStyle(v)}"><span data-short="V${v+1}">Voice ${v+1}</span><i class="pitch-meter" aria-hidden="true"><canvas class="meter-trail" aria-hidden="true"></canvas><b></b></i></button>`).join('');
  }
  [...target.children].forEach((button,v)=>{
    button.setAttribute('aria-pressed',String(voiceMuted(v)));
    button.setAttribute('aria-label',(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' rainfall');
    button.dataset.selected=String(v===selectedVoice);
    button.classList.toggle('voice-muted',voiceMuted(v));
  });
  rainTitleNodes=Array.from(target.children);
  const axis=$('rain-axis-voices');
  setValue(axis,'hidden',unifiedRain);
  if(axis.children.length!==VOICES.length)axis.innerHTML=VOICES.map((_,v)=>
    '<button type="button" class="rain-axis-voice" data-voice="'+v+'" style="'+voiceStyle(v)+'">Voice '+(v+1)+'</button>').join('');
  rainAxisNodes=Array.from(axis.children);
  rainAxisNodes.forEach((button,v)=>{
    setAttr(button,'aria-pressed',voiceMuted(v));
    setAttr(button,'aria-label',(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' rainfall');
    setAttr(button,'data-selected',v===selectedVoice);
    setClass(button,'voice-muted',voiceMuted(v));
    setValue(button,'title','Click to mute/unmute · Shift-click to select Voice '+(v+1));
  });
  // The visible axis title is the keyboard control in separate mode; the
  // meter stays clickable. Unified mode keeps its original labelled buttons.
  rainTitleNodes.forEach(button=>setValue(button,'tabIndex',unifiedRain?0:-1));
  sequenceTitleNodes=Array.from($('tracker').querySelectorAll('[data-header-voice]'));
  sequenceTitleNodes.forEach(button=>{
    const v=Number(button.dataset.headerVoice);
    button.setAttribute('aria-pressed',String(voiceMuted(v)));
    button.setAttribute('aria-label',(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1)+' sequence');
    button.closest('.voice-head').dataset.selected = String(v === selectedVoice);
    button.classList.toggle('voice-muted',voiceMuted(v));
    button.title=(voiceMuted(v)?'Unmute':'Mute')+' Voice '+(v+1);
  });
}
function refreshMixer() {
  syncVoiceGains();
  setVoiceHeads();
  updateScopeControls();
  requestScope();
  requestPlot();
}
function toggleVoiceMute(voice) {
  const state = muteVoice(mutedVoices,soloedVoice,voice);
  mutedVoices.splice(0,mutedVoices.length,...state.mutes);
  soloedVoice=state.solo;
  refreshMixer();
}
function toggleVoiceSolo(voice) {
  soloedVoice=soloVoice(soloedVoice,voice);
  refreshMixer();
}
const scopeClicks=scopeGestures(toggleVoiceMute,toggleVoiceSolo);
function updateScopeControls() {
  document.querySelectorAll('#scope-traces [data-scope-voice], #scope-registers [data-scope-voice]').forEach(el=>{
    const voice=Number(el.dataset.scopeVoice);
    const muted=String(voiceMuted(voice)),solo=String(soloedVoice===voice);
    if(el.getAttribute('aria-pressed')===muted&&el.dataset.solo===solo)return;
    el.dataset.muted=muted;
    el.dataset.solo=solo;
    el.setAttribute('aria-pressed',muted);
    el.setAttribute('aria-label',(voiceMuted(voice)?'Unmute':'Mute')+' Voice '+(voice+1)+(soloedVoice===voice?' (solo)':'')+'; double-click or Shift+Enter to solo/unsolo');
    if(el.classList.contains('scope-trace'))el.title='Click to mute/unmute · Double-click to solo/unsolo Voice '+(voice+1);
  });
}

function simulate(pattern, length) {
  const state = newClock(VOICES.length);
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

function refreshPlot() {
  invalidateRainTiles();
  const pattern = playbackPattern();
  const comparing = compareIndex === null ? null : playbackPattern(compareIndex);
  const length = tab === 'sequence'
    ? Math.max(pattern.rows.length, comparing?.rows.length ?? 0)
    : Math.max(currentMacro().loopend, compareIndex === null ? 0 : project.macros[compareIndex].loopend);
  // Preview uses one edit pass so even rows beyond a sequence's enabled loop remain inspectable.
  const editPass = sequence => tab === 'sequence' ? {...sequence, loop: false} : sequence;
  const p=simulate(editPass(pattern),length), c=comparing ? simulate(editPass(comparing),length) : {frames:[],starts:[]};
  preview=p.frames;previewRowStarts=p.starts;
  comparePreview=c.frames;compareRowStarts=c.starts;
  previewRanges = pitchRanges([preview, comparePreview],[],VOICES.length);
  requestPlot();
}

function maxChartStart() {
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
  gridVisualOffset = followingRow() && currentFrame?.rowFrames > 0
    ? stepHeight * currentFrame.frameInRow / currentFrame.rowFrames : 0;
  const body=$('tracker-rows');
  if(body){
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
  if (centered) {
    // Between row changes the marker is stationary. Geometry is invalidated
    // by scroll/resize, rebuilding the grid, and the follow-mode centering code.
    if(!markerGeometry||markerGeometry.row!==currentFrame.row){
      markerGeometry={row:currentFrame.row,top:gridMarkerTop(currentFrame.row)};
    }
    const markerTop=markerGeometry.top-gridVisualOffset;
    const preceding = Math.ceil(markerTop / stepHeight);
    start = plotRow(currentFrame) - preceding;
    offset = preceding * stepHeight - markerTop;
    // A song's timeline is absolute, while the sequence sheet is pattern-local.
    // Keep the portions beyond this pattern blank, just like the centered sheet.
    if(!gridSongWindow){
      localBase=plotRow(currentFrame)-currentFrame.row;
      localEnd=localBase+rowCount();
    }
  }
  const end = start + visibleRows() + 2;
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
  const scales=fixedPitchScales(rainPitchView,unifiedRain)??(continuous?(sameTiles?cache.scales:pitchScales(tiles.flatMap(t=>t.view),tiles.flatMap(t=>t.compareView),[])):pitchScales(view,compareView));
  return rainVisibleCache={start,end,tiles,view,compareView,unified:unifiedRain,scales};
}

function pitchScales(view, compareView,initial=previewRanges) {
  const ranges=pitchRanges([view,compareView],initial,VOICES.length);
  return (unifiedRain?[unifiedPitchRange(ranges)]:ranges).map(([low, high]) => {
    if (high < low) return [0, 255];
    const padding = Math.max(7, (32 - (high - low)) / 2);
    return [low - padding, high + padding];
  });
}

function paintRainGrid(context,tile,options){
  const {width,lane,laneCount,live,localBase,localEnd}=options;
  const height=RAIN_TILE_ROWS*stepHeight, rows=RAIN_TILE_ROWS,start=tile.start,view=tile.view;
  const rowAt=tick=>(tick-start)*stepHeight;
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
      context.fillText(patternBoundary ? patternId(songFrame.patternIndex) : formatStepNumber(localRow), chartGutter - 8, y + stepHeight / 2);
    }
  }

}

// Cache vertical geometry, shades, and gradients once per logical tile and
// visual style. Camera animation only reprojects the cached pitch centers.
// Screen-space glyph widths are never part of the horizontal transform.
function paintRainNotes(context,tile,{lane,laneIndex,laneCount,projection,styleKey}){
  tile.glyphCache??=new Map();
  let cached=tile.glyphCache.get(laneIndex);
  if(!cached||cached.styleKey!==styleKey||cached.context!==context){
    const items=[];
    const collect=(source,isComparison)=>{
      for(let voice=0;voice<VOICES.length;voice++){
        if(laneCount!==1&&voice!==laneIndex)continue;
        const laneOpacity=voiceMuted(voice)?.18:1;
        for(const run of rainNoteRuns(source,voice,tile.start,stepHeight,tab==='sequence',rainPitchView==='byte')){
          const {sample,y}=run;
          const h=Math.max(1,run.height);
          const alpha=laneOpacity*rainfallOpacity(sample.volume,sample.duty,rainfallMode);
          const color=rainfallColor(voice,sample.duty,rainfallMode,sample.macro);
          const extent=rainGlyphExtent(lane,sample.trigger,isComparison);
          let fade=null;
          if(!isComparison){
            fade=context.createLinearGradient(0,y,0,y+h);
            const [top,bottom]=rainfallShade(color);
            fade.addColorStop(0,top);fade.addColorStop(1,bottom);
          }
          items.push({pitch:sample.pitch,y,h,extent,alpha,color,fade,isComparison,trigger:sample.trigger,laneOpacity});
        }
      }
    };
    collect(tile.view,false);collect(tile.compareView,true);
    cached={styleKey,context,items};tile.glyphCache.set(laneIndex,cached);
  }
  for(const g of cached.items){
    const x=rainGlyphCenter(projection,g.pitch);
    if(x+g.extent<0||x-g.extent>lane)continue;
    context.globalAlpha=g.alpha;
    if(g.isComparison){
      context.lineWidth=1;
      context.strokeStyle=rainfallMode==='default'?'#d2dcecaa':g.color;
      if(rainfallMode==='default')context.globalAlpha=g.laneOpacity;
      context.setLineDash([2,2]);context.strokeRect(x-g.extent,g.y,g.extent*2,g.h);context.setLineDash([]);
    }else{
      context.fillStyle=g.fade;
      context.beginPath();
      context.roundRect(x-g.extent,g.y,g.extent*2,g.h+.5,Math.min(2,g.h/2));
      context.fill();
      if(g.trigger){
        if(rainfallMode==='default')context.globalAlpha=g.laneOpacity;
        context.fillStyle=g.color;
        context.fillRect(x-g.extent+1,g.y,g.extent*2-2,Math.min(1.5,g.h));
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
  context.fillText('Step', chartGutter / 2, chartAxis / 2);
  for (let v = 0; v < laneCount; v++) {
    const left = chartGutter + lane * v;
    context.fillStyle = '#354050';
    context.fillRect(Math.round(left), 0, 1, chartAxis);
    context.textAlign = 'center';
    context.fillStyle = '#d2d9e5';
    if(unifiedRain)context.fillText('Shared pitch axis', left + lane / 2, 16);
    const [low, high] = scales[v];
    context.font = '12px "SFMono-Regular", Consolas, monospace';
    context.fillStyle = '#a5b0c3';
    context.textAlign = 'left';
    context.fillText(pitchLabel(Math.max(MIN_EFFECTIVE_PITCH, Math.floor(low))), left + 7, 40);
    context.textAlign = 'right';
    context.fillText(pitchLabel(Math.min(MAX_EFFECTIVE_PITCH, Math.ceil(high))), left + lane - 7, 40);
  }
  context.fillStyle = '#354050';
  context.fillRect(0, 30, width, 1);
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
      // tile track is its sibling, so glyph widths never inherit scaleX.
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
    // Fast mode explicitly accepts stretched glyphs. Reparent existing
    // backing stores beneath the compositor camera, without reallocating.
    if(entry.fast!==fast){
      (fast?strip:clip).append(track);entry.fast=fast;
    }
    motion.update(scale,lane,!pitchMotionEnabled(rainPitchView,reducePitchMotion.matches));
    const moving=motion.active();animating||=moving;
    const current=motion.sample()??motion.to;
    const tileStyle=styleKey+(fast?':fast':rainPitchView==='byte'?':byte':':raster');
    const paint=(context,tile,projection)=>paintRainNotes(context,tile,{lane,laneIndex,laneCount,projection,styleKey:tileStyle});
    const options={width:lane,dpr,tileHeight:RAIN_TILE_ROWS*stepHeight,stepHeight,top,styleKey:tileStyle,capacity};
    if(fast){
      // Include overscan pitches in every new tile's source coordinate
      // space; otherwise a later pan could reveal clipped note pixels.
      const basis=tile=>{
        const ranges=tile.pitchRanges??=pitchRanges([tile.view,tile.compareView],[],VOICES.length);
        const [low,high]=laneCount===1?(ranges.some(([lo,hi])=>hi>=lo)?unifiedPitchRange(ranges):[Infinity,-Infinity]):ranges[laneIndex];
        return pitchProjection(high>=low?[Math.min(scale[0],low-7),Math.max(scale[1],high+7)]:scale,lane);
      };
      // The wrapper animates one affine transform per lane. Existing
      // tile pixels and child transforms stay unchanged even after settle.
      pool.display(tiles,{...options,projection:{target:motion.reference,basis,settled:false}},paint);
    }else{
      // Accurate mode paints fixed-width glyphs at the actual camera.
      pool.display(tiles,{...options,rasterProjection:current},paint);
    }
    return fixedPitchView(rainPitchView)?scale:projectionRange(current);
  });
  if(animating)requestPlot();
  return visualScales;
}

function drawChart(){
  requestScope();
  updateGridVisualOffset();
  if(offscreen.has(rainPanel))return;
  const canvas=$('rainfall'),rect=canvasSize(canvas);
  if(!rect.width||!rect.height)return;
  const dpr=window.devicePixelRatio||1,width=rect.width,height=rect.height;
  const live=tab==='sequence'&&currentFrame!==null;
  const staticRows=Math.ceil((height-chartAxis+chartOffset)/stepHeight);
  const {start,offset,localBase,localEnd,end}=live?liveWindow():{
    start:chartStart,offset:chartOffset,localBase:null,localEnd:null,end:chartStart+staticRows+1
  };
  const {tiles,view,compareView}=acquireRainWindow(live,start,end,localBase,localEnd);
  const laneCount=unifiedRain?1:VOICES.length,lane=(width-chartGutter)/laneCount;
  // A fixed lane reference isolates each tile from pitch fit changes.
  // Only the camera transform moves horizontally during playback.
  const scales=fixedPitchScales(rainPitchView,unifiedRain)??(rainVisibleCache.unified===unifiedRain&&rainVisibleCache.scales?rainVisibleCache.scales:live&&songMode()?pitchScales(tiles.flatMap(t=>t.view),tiles.flatMap(t=>t.compareView),[]):pitchScales(view,compareView));
  rainVisibleCache.unified=unifiedRain;rainVisibleCache.scales=scales;
  chartGeometry={start,offset,lane,live,view,unified:unifiedRain};
  const top=start+offset/stepHeight;
  const capacity=Math.ceil((height-chartAxis)/stepHeight/RAIN_TILE_ROWS)+2;
  const styleKey=JSON.stringify([width,dpr,laneCount,live,songMode(),localBase,localEnd]);
  rainCanvasTiles??=new RainCanvasTiles($('rain-tile-track'));
  rainCanvasTiles.display(tiles,{width,dpr,tileHeight:RAIN_TILE_ROWS*stepHeight,stepHeight,top,styleKey,capacity},(context,tile)=>paintRainGrid(context,tile,{width,lane,laneCount,live,localBase,localEnd}));
  const traceStyleKey=JSON.stringify([styleKey,rainfallMode,VOICES.map((_,voice)=>voiceMuted(voice))]);
  const visualScales=displayRainPitch(tiles,{width,dpr,lane,laneCount,scales,top,styleKey:traceStyleKey,capacity});
  const clipHeight=height-chartAxis;
  const dimBefore=$('rain-dim-before'),dimAfter=$('rain-dim-after');
  const focused=live&&gridSongWindow;
  setValue(dimBefore,'hidden',!focused);setValue(dimAfter,'hidden',!focused);
  if(focused){
    const top=Math.max(0,Math.min(clipHeight,(focused.activeBase-start)*stepHeight-offset));
    const bottom=Math.max(0,Math.min(clipHeight,(focused.activeEnd-start)*stepHeight-offset));
    setStyle(dimBefore,'transform','scaleY('+(clipHeight>0?(top/clipHeight).toFixed(6):0)+')');
    setStyle(dimAfter,'transform','scaleY('+(clipHeight>0?((clipHeight-bottom)/clipHeight).toFixed(6):0)+')');
  }
  drawRainAxis(canvas.getContext('2d'),width,height,dpr,lane,laneCount,visualScales);
  const marker=live?plotRow(currentFrame):selected;
  const rows=Math.ceil((height-chartAxis+offset)/stepHeight);
  const markerEl=$('rain-marker');
  setValue(markerEl,'hidden',marker<start||marker>=start+rows);
  if(!markerEl.hidden){
    setValue(markerEl.style,'transform','translate3d(0px, '+((marker-start)*stepHeight-offset)+'px, 0px)');
    setText(markerEl.firstElementChild,live&&songMode()&&currentFrame.row!=null?formatStepNumber(currentFrame.row):formatStepNumber(marker));
  }
  const active=source=>source.some(frame=>frame.voices.some(sample=>sample?.duty&&sample.volume!==0));
  if(rainVisibleCache.hasActive===undefined)rainVisibleCache.hasActive=active(view)||active(compareView);
  setValue($('chart-empty'),'hidden',rainVisibleCache.hasActive);
  const shown = live ? currentFrame : preview[previewRowStarts[selected]];
  meterFrame = currentFrame ?? shown;
  meterScales = visualScales;
  setClass($('rain-voices'),'unified-meters',unifiedRain);
  updateVoiceMeters(shown);
  setValue($('legend-key'),'className','duty-key '+(rainfallMode==='default'?(compareIndex!==null?'compare':''):rainfallMode==='voice'?'sat-key':rainfallMode==='macro'?'macro-key':'hue-key'));
  const mapping = rainfallMode === 'default' ? 'Brightness = duty' : (rainfallMode === 'voice' ? 'Voice = color · Duty = saturation' : rainfallMode==='macro'?'Macro index = hue':'Duty = hue') + ' · Volume = opacity';
  setText($('legend-text'),mapping+(compareIndex!==null?' · Outline = comparison':''));
  setText($('rain-position'),live
    ? tab === 'macro' ? 'Macro step ' + formatStepNumber(chartCursor(shown) ?? 0) : (songMode() && shown.patternIndex != null ? patternId(shown.patternIndex) + ' · ' : '') + 'Tick ' + digits(shown.tick, 4)
    : (tab === 'macro' ? 'Macro' : 'Sequence') + ' preview · ' + formatStepNumber(start) + '–' + formatStepNumber(start + Math.max(0, (view.length ? plotRow(view.at(-1)) - start : 0))));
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
    for(const [id,value] of [['length',entry.rows.length],['loopstart',entry.loopstart],['loopend',entry.loopend]])setValue($(id),'value',String(value));
    setAttr($('loop'),'aria-pressed',entry.loop);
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

function updatePlayingRow(follow = true) {
  if (tab === 'macro') {
    if(lastPlayingRow!==null)playingRow(lastPlayingRow)?.classList.remove('playing');
    lastPlayingRow = null; if($('grid-scroll').classList.contains('follow-active'))setFollowPadding(false); return;
  }
  const row = songMode() && currentFrame?.patternIndex !== patternIndex ? null : chartCursor(currentFrame) ?? null;
  const changed = lastPlayingRow !== row;
  if (changed) {
    playingRow(lastPlayingRow)?.classList.remove('playing');
    playingRow(row)?.classList.add('playing');
    lastPlayingRow = row;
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
  if(document.activeElement!==$('speed-value'))setValue($('speed-value'),'value',String(project.framesPerRow));
  const average=Math.max(1,project.framesPerRow*150/project.tempo);
  $('speed-value').title=average.toFixed(2)+' frames/row · '+(engineHz(project)/average).toFixed(2)+' rows/s at '+engineHz(project)+' Hz';
  $('speed-minus').disabled = project.framesPerRow <= 1;
  $('speed-plus').disabled = project.framesPerRow >= MAX_FRAMES_PER_ROW;
  }
  updateTransportReadout();
}

function updateTransportReadout() {
  requestScope();
  const row = currentFrame?.row;
  setText($('seq-step'),row == null ? '---' : formatStepNumber(row));
  setText($('tick'),digits(currentFrame?.tick ?? 0, 4));
  updateSongPosition();
  updateSeekReadout();
  setClass($('status-dot'),'active',playing);
  setText($('play-status'),playing
    ? currentFrame?.row === null ? 'Macro tail' : 'Playing'
    : currentFrame ? 'Paused' : 'Stopped');
}

function syncVoiceGains() {
  if (!audioContext) return;
  const now = audioContext.currentTime;
  voiceBuses.forEach((bus, voice) => {
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(voiceMuted(voice) ? 0 : Math.min(1,4/VOICES.length), now);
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
    '<div class="register-line"><span data-register="pitch">---</span><span data-register="macro">---</span></div>' +
    '<div class="register-line"><span data-register="step">S–</span><span data-register="duty">D–</span><span data-register="volume">V–</span></div></div>').join('');
  $('scope-traces').innerHTML = VOICES.map((_, v) =>
    '<div class="scope-trace scope-control" role="button" tabindex="0" data-scope-voice="' + v + '" style="' + voiceStyle(v) + '"><span class="scope-voice-label">V' + (v+1) + '</span><canvas id="voice-scope-' + v + '" role="img" aria-label="Voice ' + (v+1) + ' waveform" title="Actual voice audio · centered rising edge · 20 ms"></canvas></div>').join('');
  scopeTitleNodes=Array.from($('scope-traces').children);
  if(!scopeHandlersReady)for (const target of [$('scope-registers'),$('scope-traces')]) {
    target.addEventListener('click',e=>{
      const el=e.target.closest('[data-scope-voice]');if(el)scopeClicks.click(Number(el.dataset.scopeVoice),e.detail);
    });
    target.addEventListener('dblclick',e=>{
      const el=e.target.closest('[data-scope-voice]');if(el){e.preventDefault();scopeClicks.double(Number(el.dataset.scopeVoice));}
    });
    target.addEventListener('keydown',e=>{
      const el=e.target.closest('[data-scope-voice]');
      if(!el||!['Enter',' '].includes(e.key)||e.repeat)return;
      e.preventDefault();e.stopPropagation();
      if(e.shiftKey)scopeClicks.double(Number(el.dataset.scopeVoice));
      else scopeClicks.click(Number(el.dataset.scopeVoice),0);
    });
  }
  scopeHandlersReady=true;
  updateScopeControls();
}

function updateScopeRegisters() {
  [...$('scope-registers').children].forEach((card, voice) => {
    const slot = visualAuditionSlot(voice);
    const sample = slot >= 0 ? auditionMeters[slot] : meterFrame?.voices[voice];
    const muted = (slot < SEQUENCE_AUDITIONS && voiceMuted(voice)) || audioMuted;
    const value = (field, label) => {
      const node = card.querySelector('[data-register="' + field + '"]');
      if (node.textContent !== label) node.textContent = label;
    };
    value('pitch', sample?.pitch == null ? '---' : pitchLabel(sample.pitch));
    value('macro', sample?.macro == null ? '---' : macroId(sample.macro));
    value('step', sample?.step == null ? 'S–' : 'S' + formatStepNumber(sample.step));
    value('duty', sample?.duty == null ? 'D–' : (sample.noiseFreq ? 'N'+sample.noiseFreq+' ' : '')+'D' + sample.duty);
    value('volume', sample?.volume == null ? 'V–' : 'V' + sample.volume);
    setAttr(card,'data-muted',muted);
    setValue(card,'title','Click to mute/unmute · Double-click to solo/unsolo · Voice ' + (voice+1) + (muted ? ' (muted)' : '') + (sample
      ? ' · pitch ' + pitchLabel(sample.pitch) + ' (effective ' + sample.pitch + ') · macro ' + macroId(sample.macro) +
        ' · step ' + sample.step + ' · duty ' + sample.duty + '/255 · volume ' + (sample.volume ?? 255) + '/255' + (sample.noiseFreq ? ' · LFSR '+noiseFrequency(sample.noiseFreq).toFixed(1)+' Hz' : '') : ' · idle'));
  });
}

// Draw actual Web Audio samples. Place a rising zero-crossing at the
// midpoint for each single-voice scope, so the signal is phase-centered.
function plotScope(canvas, analyser, color, mixed, live, label) {
  const rate = audioContext?.sampleRate || 48000;
  const count = Math.min(SCOPE_FFT, Math.max(2, Math.round(rate * SCOPE_SECONDS)));
  let start = SCOPE_FFT - count;
  if (live && analyser) {
    analyser.getFloatTimeDomainData(scopeBuffer);
    if (!mixed) {
      const half = Math.floor(count / 2), center = start + half;
      const first = Math.max(half + 1, center - Math.round(rate * .032));
      for (let i = center; i >= first; i--) {
        if (scopeBuffer[i - 1] <= 0 && scopeBuffer[i] > 0) { start = i - half; break; }
      }
    }
  } else scopeBuffer.fill(0);
  let peak = 0;
  for (let i = start; i < start + count; i++) peak = Math.max(peak, Math.abs(scopeBuffer[i]));
  const state = audioMuted ? 'muted' : peak > .0001 ? 'active' : 'idle';
  const aria = label + ' · 20 ms · ' + state;
  if (canvas.getAttribute('aria-label') !== aria) canvas.setAttribute('aria-label', aria);
  const size=canvasSize(canvas);
  if (size.width <= 0 || size.height <= 0) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(size.width * dpr), h = Math.round(size.height * dpr);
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
  for (let i = 0; i < count; i++) {
    const x = 1 + (w - 2) * i / (count - 1);
    const y = h/2 - Math.max(1, h/2 - 2*dpr) * scopeBuffer[start+i] / amplitude;
    if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  }
  ctx.stroke();
}

function updateVoiceTitleGlow(live) {
  // No layout reads, no node creation; cached title nodes and unchanged style values are reused.
  for (let voice=0;voice<VOICES.length;voice++) {
    const slot=visualAuditionSlot(voice);
    const sample=slot>=0?auditionMeters[slot]:playing?currentFrame?.voices[voice]:null;
    const muted=audioMuted || (slot<SEQUENCE_AUDITIONS && voiceMuted(voice));
    const level=voiceTitleGlow(sample,live,muted)+'%';
    const head=sequenceTitleNodes[voice],scope=scopeTitleNodes[voice],rain=rainTitleNodes[voice],axis=rainAxisNodes[voice];
    if(head)setStyle(head,'--voice-glow',level);
    if(scope&&!offscreen.has(voiceScopePanel))setStyle(scope,'--voice-glow',level);
    if(!offscreen.has(rainPanel)) {
      if(rain)setStyle(rain,'--voice-glow',level);
      if(axis)setStyle(axis,'--voice-glow',level);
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
  if(!offscreen.has(rainPanel)){
    updateScopeRegisters();
    plotScope($('audio-scope'), mixAnalyser, '#d2e2ed', true, live, 'Summed audio waveform');
  }
  if(!offscreen.has(voiceScopePanel))for (let voice = 0; voice < VOICES.length; voice++) {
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

function updateAuditionStatus() {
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
      {lookahead:.12,timingHz:engineHz(project),chunkFrames:Math.max(1,Math.round(engineHz(project)*.05)),lead:.012});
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
  for (const voice of auditionRelease(auditionState, key, project.macros)) {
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
}

function tickOnce() {
  const frame = advancePlayback(clock);
  const compared = advanceComparison(compareClock);
  recordFrame(frame, compared);
}

function produceSequenceFrame() {
  const frame = advancePlayback(renderClock);
  const compared = advanceComparison(renderCompareClock);
  return {samples: frame.voices, frame, compared, clock: copyClock(renderClock), compareClock: copyClock(renderCompareClock)};
}

function acceptSequenceFrame(entry) {
  clock = copyClock(entry.clock);
  compareClock = copyClock(entry.compareClock);
  recordFrame(entry.frame, entry.compared);
}

function pumpSequenceBuffer() {
  if (!sequenceStream) {
    sequenceStream = new BufferedStream(audioContext, sequenceDestination, VOICES.length, {lookahead: backgroundAudio ? 3 : .25,timingHz:engineHz(project)});
    renderClock = copyClock(clock);
    renderCompareClock = copyClock(compareClock);
  }
  sequenceStream.lookahead = backgroundAudio ? 3 : .25;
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
  setAttr(slider,'aria-valuetext',output.textContent + (dest ? ' · ' + patternId(dest.patternIndex) + ' row ' + formatStepNumber(dest.row) : ''));
}

function resumeTransport() {
  enableAudio();
  playing = true;
  rebaseWallClock();
  runClock();
  timer = setInterval(runClock, 6);
  updateTransport();
}

function seekToOrderRow(orderIndex, row, resume = playing) {
  if (!inRange(orderIndex,0,project.songOrder.length-1)) return;
  const targetIndex = project.songOrder[orderIndex];
  row = Math.max(0, Math.min(row, songPatternEnd(project.patterns[targetIndex]) - 1));
  resetTransport(false);
  selectedOrderIndex = orderIndex;
  patternIndex = targetIndex;
  transportPatternIndex = targetIndex;
  transportCompareIndex = null;
  if (tab === 'sequence') selected = row;
  clock = clockAtSongRow(project, project.framesPerRow, orderIndex, row);
  if(tab==='sequence'&&followMode)frames=seekHistory(project,orderIndex,row,clock);
  currentFrame = advancePlayback(copyClock(clock));
  if (tab === 'sequence') {
    chartStart = row;
    chartOffset = 0;
    render(); keepRowVisible(row);
  } else updateTransport();
  if (resume) resumeTransport();
}
function seekToPatternRow(row, resume = playing) {
  resetTransport(false);
  transportPatternIndex = patternIndex;
  transportCompareIndex = tab === 'sequence' ? compareIndex : null;
  if (tab === 'sequence') selected = row;
  clock = clockAtRow(project.patterns[transportPatternIndex],project.macros,project.framesPerRow,row,project.tempo);
  if(transportCompareIndex!==null)compareClock=clockAtRow(project.patterns[transportCompareIndex],project.macros,project.framesPerRow,row,project.tempo);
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
  timelineCache = null;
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
    ? 'Buffered PCM · 250 ms lookahead. Click to use oscillators.'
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

function loadProject(incoming) {
  resetTransport(false);
  update(() => {
    project = projectFromJSON(incoming);
    patternIndex = 0;
    selectedOrderIndex = 0;
    orderScrollLeft = 0;
    macroIndex = 0;
    compareIndex = null;
    tab = 'sequence';
    noteEdit = false;
    selected = 0;
    chartStart = 0;
    chartOffset = 0;
    $('grid-scroll').scrollTop = 0;
  });
}

function fileDialog() {
  const format = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Makassar'});
  const choices = snapshots.map((snapshot, index) => {
    const date = new Date(snapshot.time);
    const label = Number.isNaN(date.getTime()) ? '' : format.format(date) + ' WITA';
    return `<button class="button" data-snapshot="${index}"><span>${escape(snapshot.project.name)}</span><span class="option-note">${escape(label)}</span></button>`;
  }).join('');
  openDialog('Open project', `
    <p>Open a saved version from this browser, import a project, or explore the examples.</p>
    <div class="options-list">${choices}</div>
    <div class="dialog-actions"><button class="button" id="import-json">${icon('open')}Import JSON</button><button class="button" id="new-project">${icon('plus')}New blank</button><button class="button" id="open-example">Browse examples</button></div>`);
  $('dialog-content').querySelectorAll('[data-snapshot]').forEach(button => button.addEventListener('click', () => {
    loadProject(clone(snapshots[Number(button.dataset.snapshot)].project));
    $('dialog').close();
    note('Opened a saved version.');
  }));
  $('import-json').addEventListener('click', () => $('import-file').click());
  $('new-project').addEventListener('click', () => {
    loadProject(starterProject(false));
    $('dialog').close();
  });
  $('open-example').addEventListener('click', exampleDialog);
}

function exampleDialog() {
  const entries = [...examples.map(example => ({...example, project: example.create()})), ...uploadedExamples];
  const groups = ['Music', 'Experiment'].map(kind => `
    <h3 class="example-group">${kind === 'Music' ? 'Original music' : 'Macro experiments'}</h3>
    <div class="options-list example-list">${entries.filter(entry => entry.kind === kind).map(entry => `
      <button class="button example-option" data-example="${entry.id}">
        <span class="example-details"><strong>${escape(entry.title)}</strong><span>${escape(entry.description)}</span></span>
        <span class="option-note example-meta">${entry.meta?entry.meta.map(escape).join('<br>'):`${entry.project.patterns.length} patterns<br>${entry.project.framesPerRow} ${entry.project.tempo===150?'frames/row':'speed · tempo '+entry.project.tempo}<br>${entry.project.macros.length} macros`}</span>
      </button>`).join('')}</div>`).join('');
  openDialog('Examples', `
    <p>Open a complete editable project. Save your current work first, or use Undo to return to it during this session.</p>
    ${groups}
    <div class="dialog-actions"><button class="button" id="back-to-projects">Saved projects &amp; import</button></div>`);
  $('dialog-content').querySelectorAll('[data-example]').forEach(button => button.addEventListener('click', async () => {
    const entry = entries.find(item => item.id === button.dataset.example);
    const choices=[...$('dialog-content').querySelectorAll('[data-example]')];
    choices.forEach(choice=>choice.disabled=true);
    try {
      if(entry.load)note('Loading '+entry.title+'…');
      const incoming=entry.load?await entry.load():entry.project;
      // Validate before touching current project/transport; a cancelled or
      // broken import never clears the user's open draft.
      if(!button.isConnected||!$('dialog').open)return;
      projectFromJSON(incoming);
      scopeClicks.clear();
      mutedVoices.fill(false);
      soloedVoice=null;
      syncVoiceGains();
      loadProject(incoming);
      $('dialog').close();
      note('Opened ' + entry.title + '. Press Play to listen.');
    } catch(error){
      if(button.isConnected&&$('dialog').open)note('Could not open '+entry.title+': '+error.message);
    } finally{
      choices.forEach(choice=>choice.disabled=false);
    }
  }));
  $('back-to-projects').addEventListener('click', fileDialog);
}

function download(text, suffix, type) {
  const filename = project.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'macro-tracker';
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + suffix;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportDialog() {
  openDialog('Export project', `<div class="options-list">
    <button class="button" id="export-json"><span>Project JSON</span><span class="option-note">Editable project and backup</span></button>
    <button class="button" id="export-h"><span>ESP32 C header</span><span class="option-note">Macro arrays and sequence bytes</span></button>
  </div><p>The C header contains the data, the engine clock, per-macro rate divisors and frames-per-row settings, and the loop and trigger conventions.</p>`);
  $('export-json').addEventListener('click', () => {
    download(JSON.stringify(project, null, 2) + '\n', '.json', 'application/json');
    $('dialog').close();
  });
  $('export-h').addEventListener('click', () => {
    download(cHeader(project), '_tracker.h', 'text/plain');
    $('dialog').close();
  });
}

function showGuide() {
  openDialog('Tracker guide', `
    <p><strong>Sequence.</strong> Each row lasts Speed frames (1–256, 6 by default). A frame is one tick of the adjustable 12–1920 Hz engine clock (60 Hz default). A note with a macro index triggers that voice; a pitch-only note changes the base without restarting the running macro. An empty cell continues the current macro. Retriggers start at macro step 0, including when they select the same macro.</p>
    <p><strong>Song order.</strong> Song plays the full arrangement (P01, P02, … by default), continuously carrying active macros into the next pattern. Edit Order to rearrange or repeat patterns; Loop song wraps the order. Each entry plays once, from row 0 to loop end when the pattern loop is enabled, otherwise its full length. Pattern mode auditions only the selected pattern and respects its individual loop start/end. Comparing patterns switches to Pattern mode. Shift+Space starts at the selected order occurrence in Song mode. Drag the transport seek bar to jump to another position. First/Last jump to row 000 of the first or last sequence occurrence; Previous/Next jump to row 000 of adjacent occurrences. In Pattern mode these buttons use the pattern bank. Speed and Tempo live together in Song order.</p>
    <p><strong>Volume.</strong> The inline sequence V column accepts hexadecimal 0–F in Edit mode. Blank leaves the volume unchanged, and volume-only edits never retrigger a macro. Macro Volume is 0–255 per frame. Output amplitude = macro volume × inline volume / 15; PWM duty remains independent. Hardware needs separate amplitude control to reproduce this.</p>
    <p><strong>Tempo.</strong> At tempo 150, Speed is frames/row. Other tempos distribute Speed × 150 / tempo across whole engine frames; macro timing is unchanged.</p>
    <p><strong>Macros.</strong> Edit <code>pitches[256]</code> and <code>duties[256]</code> with ABS or REL on each step. A byte spans 64 semitones in four fine steps each. ABS is an unsigned byte (0–255). REL is a signed byte (−128 to +127) added to the unsigned base, yielding effective pitch −128 to 382 without wrapping. Existing files keep their two’s-complement byte encoding. Sequence pitch also accepts notes such as C4+1.</p>
    <p><strong>Timing.</strong> Set the engine clock in the transport to 12–1920 Hz. A macro uses its own Rate (×1, 1/2, 1/4, 1/8, 1/16, 1/32), holding every step for 1, 2, 4, 8, 16 or 32 engine ticks. Fractional Hz is supported to 0.001 Hz. The sequence advances once per Speed frames (6 = 10 rows/second at 60 Hz, tempo 150). Buffered PCM is required above 60 Hz for exact audio timing. Changing Speed during playback takes effect at the next row. Loop end is exclusive. In a macro it also sets the active length. Duty 0 mutes that step while its macro clock advances. When a finite sequence ends, the macros keep looping. Stop resets all voices to muted.</p>
    <p><strong>Panel splitter.</strong> Drag the divider to resize the editor and Rainfall (width side by side, height when stacked). Use arrow keys or double-click / Enter to reset. Sizes are remembered locally. Wide arrangements stack automatically; choose Side by side to override.</p>
    <p><strong>Follow-mode.</strong> In Sequence, keep the audible row and the selection centered, with Rainfall aligned beside it. Turn Follow-mode off to browse and edit without moving the cursor automatically.</p>
    <p><strong>Rainfall.</strong> Time runs down, and pitch runs left to right within each voice. Each sequence row shows its individual macro frames. Choose 1–16 voices in Song order; older projects default to four. More than four independent hardware PWM pitches may require a software mixer / I²S. Voice color mode uses voice hue, duty saturation (white at extremes) and volume opacity; Duty hue mode maps duty directly to hue, with volume opacity. Macro hue colors by the active macro index consistently across voices, with volume opacity and the same shaded notes. Individual voice scopes appear above the editor; the summed mix and live registers are always visible above Rainfall. Click a voice scope or its register to mute/unmute it; double-click to solo/unsolo it, restoring prior mutes. Unified overlays the four voices on one pitch axis. Pitch view lets you choose Smooth (animated pan/zoom), Snap (one redraw per changed range), or Full range (Unified fixed −128…382, no horizontal zoom). Switching back to Separate selects Snap. Click a voice's header in either panel to mute or unmute it; Shift-click rainfall headers selects the preview voice. Compare overlays another entry as outlines. On the Macros tab, select a rainfall lane and set Preview base to audition the selected macro.</p>
    <p><strong>Piano entry.</strong> In Macros, press piano keys to audition the selected macro on the preview voice. Use Piano keys to focus audition after editing a field. In Sequence, turn Edit mode on and focus a pitch cell. Z S X D C V G B H N J M play C-3 through B-3; Q 2 W 3 E R 5 T 6 Y 7 U play C-4 through B-4. Extra keys , L . ; / play C-4 through E-4; I 9 O 0 P [ = ] play C-5 through G-5. Hold Shift to lower the bottom row to octave 2 or raise the top row to octave 5. Hold a key to audition the selected Macro at its configured rate, then release to play its paired Release macro once (no looping). Stop silences playback and audition. Auto Macro on fills empty macro cells; off leaves pitch-only events. Existing macro assignments are preserved. Each note enters immediately and advances one row. Delete/Backspace clears the trigger. Edit mode off auditions without writing. Pitch and Macro cells are cursor-only. Use 1–0 in a Macro cell to choose the mapped macro, or Alt+1–0 in Pitch; change assignments under Keys. Arrow keys navigate, Space starts at row 0 or pauses; Shift+Space starts at the selected row. The Play button starts from the cursor when stopped, and the seek bar jumps to a row even while playing.</p>
    <p><strong>Audio.</strong> Buffer is the default audio engine. It renders continuous PWM samples ahead at the device sample rate with a 250 ms target lookahead (3 seconds while hidden). Playback continues in a background tab or the Macros editor; the browser may still suspend audio when the device sleeps. The playhead follows audible frames, and edits regenerate queued audio at a frame boundary. Click Buffer to switch to the oscillator engine for comparison (noise projects require Buffer). Macro Noise 0 disables the gate; 1–255 clocks a separate 15-bit LFSR logarithmically from 16 Hz to 16 kHz whose bit is ANDed with PWM. Stop cancels all scheduled audio, including live audition and release.</p>
    <p><strong>Examples.</strong> Open an original song or a macro experiment from Examples. Each has editable patterns and macros for comparison, playback, and export.</p>
    <p><strong>Editing.</strong> Use Up, Down, or Enter to move through cells. Paste tab-separated sequence pitch, macro and volume columns or macro pitch, duty and volume columns. Save stores a version in this browser. Export JSON for a portable copy.</p>`);
}

$('tracker').addEventListener('focusin', event => {
  const target = event.target.closest('[data-row]');
  if (!target) return;
  const voice = target.dataset.voice === undefined ? undefined : Number(target.dataset.voice);
  selectRow(Number(target.dataset.row), voice, true);
});

$('tracker').addEventListener('click', event => {
  if(event.target.closest('.neighbor-row'))return;
  const voiceHeader = event.target.closest('[data-header-voice]');
  if (voiceHeader) {toggleVoiceMute(Number(voiceHeader.dataset.headerVoice)); return;}
  const target = event.target.closest('button[data-row]');
  if (!target) return;
  const row = Number(target.dataset.row);
  selectRow(row);
  if (target.dataset.field === 'mode') {
    update(() => { currentMacro().relative[row] = !currentMacro().relative[row]; }, false);
    syncRow(row, 0);
    const pitch = playingRow(row).querySelector('[data-field=pitch]');
    pitch.defaultValue = pitch.value;
  }
});

$('tracker').addEventListener('dblclick', event => {
  const target = event.target.closest('button.row-select');
  if (tab !== 'sequence' || !target) return;
  const row = Number(target.dataset.row);
  if (transportSongMode()) {
    const orderIndex=selectedSongOrderIndex();
    if (orderIndex >= 0) seekToOrderRow(orderIndex,row,playing);
  } else seekToPatternRow(row,playing);
});

$('tracker').addEventListener('change', event => {
  if (event.target.matches('.cell-input')) commitCell(event.target);
});

// Browsers may send paste to the document rather than to a focused table cell.
document.addEventListener('paste', event => {
  const target = document.activeElement;
  if (!target?.matches('#tracker-rows .cell-input')) return;
  if (tab === 'sequence' && !noteEdit) {event.preventDefault();return;}
  if (pasteGrid(target, event.clipboardData.getData('text/plain'))) event.preventDefault();
});

$('tracker').addEventListener('keydown', event => {
  const target = event.target;
  const seq = tab === 'sequence';
  if (seq && !event.ctrlKey && !event.metaKey && !event.isComposing && target.matches('[data-row]')) {
    const slot=macroKeySlot(event.code);
    if (slot !== null && !event.shiftKey && (event.altKey || target.matches('[data-field=macro]'))) {
      event.preventDefault();
      if (!event.repeat) selectMacroByKey(slot,target,noteEdit && !event.altKey && target.matches('[data-field=macro]'));
      return;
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
      const value=/^[0-9a-f]$/i.test(event.key)?parseInlineVolume(event.key):null;
      const next=editSequenceCell(currentPattern().rows[row][voice],'volume',value);
      update(()=>{currentPattern().rows[row][voice]=next;},false);
      syncRow(row,voice);for(const cell of playingRow(row).querySelectorAll('[data-voice="'+voice+'"]'))cell.defaultValue=cell.value;
      if(value!==null)focusSequenceCell(Math.min(row+1,rowCount()-1),voice,'volume');
      return;
    }
    if (noteEdit && target.matches('[data-field=macro]') && ['Delete','Backspace'].includes(event.key)) {
      event.preventDefault();const row=Number(target.dataset.row),voice=Number(target.dataset.voice);
      const cell=currentPattern().rows[row][voice];
      if (cell?.macro != null) update(()=>{cell.macro=null;},false);
      syncRow(row,voice);return;
    }
    if (target.matches('.cell-input') && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const column=Number(target.dataset.voice)*3+seqFields.indexOf(target.dataset.field);
      const next=Math.max(0,Math.min(VOICES.length*3-1,column+(event.key==='ArrowLeft'?-1:1)));
      focusSequenceCell(Number(target.dataset.row),Math.floor(next/3),seqFields[next%3]);return;
    }
  }
  if (!target.matches('[data-row]') || !['ArrowDown','ArrowUp','Enter'].includes(event.key)) return;
  if (event.key === 'Enter' && target.tagName === 'BUTTON') return;
  event.preventDefault();
  if (!seq && target.matches('.cell-input')) commitCell(target);
  const direction=event.key==='ArrowUp'||(event.key==='Enter'&&event.shiftKey)?-1:1;
  const row=Math.max(0,Math.min(activeGridCount()-1,Number(target.dataset.row)+direction));
  const selector=target.dataset.field?'[data-field="'+target.dataset.field+'"]':'.row-select';
  const voice=target.dataset.voice===undefined?'':'[data-voice="'+target.dataset.voice+'"]';
  keepRowVisible(row);
  const next=playingRow(row)?.querySelector(selector+voice);
  next?.focus({preventScroll:true});if (!seq && next?.tagName==='INPUT') next.select();
});

function syncChartScroll() {
  if (tab === 'sequence' && currentFrame !== null) { if (followingRow()) requestPlot(); return; }
  const top = $('grid-scroll').scrollTop;
  chartStart = Math.min(maxChartStart(), Math.floor(top / stepHeight));
  chartOffset = top % stepHeight;
  requestPlot();
}

$('grid-scroll').addEventListener('scroll', () => {
  markerGeometry=null;
  updateGridWindow();
  syncChartScroll();
  if ($('grid-scroll').scrollLeft !== lastScopeScrollLeft) alignVoiceScopes();
});

for(const control of [$('rain-voices'),$('rain-axis-voices')])control.addEventListener('click', event => {
  const button = event.target.closest('[data-voice]');
  if (!button) return;
  if (event.shiftKey) {if(tab==='macro')stopAuditions();selectedVoice=Number(button.dataset.voice);setVoiceHeads();updateInspect();renderNoteOptions();refreshPlot();} else toggleVoiceMute(Number(button.dataset.voice));
});

$('rainfall').addEventListener('click', event => {
  if (!chartGeometry) return;
  const {start, live, offset, lane, view, unified} = chartGeometry;
  const x = event.offsetX;
  const voice = unified || x < chartGutter ? undefined : Math.max(0, Math.min(VOICES.length-1, Math.floor((x - chartGutter) / lane)));
  if (event.offsetY < chartAxis) return;
  const index = Math.floor((event.offsetY - chartAxis + offset) / stepHeight);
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
document.querySelector('.tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 'sequence' : event.key === 'End' ? 'macro' : tab === 'sequence' ? 'macro' : 'sequence';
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
  setSpeed(Math.max(1, Math.min(MAX_FRAMES_PER_ROW, project.framesPerRow + delta)));
}
function setSpeed(speed) {
  if (speed === project.framesPerRow) return;
  update(() => { project.framesPerRow = speed; }, false);
  updateTransport();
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
$('follow-mode').addEventListener('click', () => {
  followMode = !followMode;
  try { localStorage.setItem('esp32-macro-tracker-follow', String(followMode)); } catch {}
  $('follow-mode').setAttribute('aria-pressed', String(followMode));
  const active = followingRow();
  setFollowPadding(active);
  if (active) centerFollowRow(currentFrame.row);
  else syncChartScroll();
  requestPlot();
});
$('undo').addEventListener('click', () => restore(true));
$('redo').addEventListener('click', () => restore(false));
function closeSongHeadingEdit() {
  $('song-heading-edit').hidden = true;
  $('song-heading').hidden = false;
  $('rename-project').hidden = false;
}
$('rename-project').addEventListener('click', () => {
  $('song-title-input').value = project.name;
  $('song-subtitle-input').value = project.subtitle ?? (project.artist ? 'By ' + project.artist : '');
  $('song-heading').hidden = true;
  $('rename-project').hidden = true;
  $('song-heading-edit').hidden = false;
  $('song-title-input').focus();
  $('song-title-input').select();
});
$('cancel-song-edit').addEventListener('click', closeSongHeadingEdit);
$('song-heading-edit').addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); closeSongHeadingEdit(); $('rename-project').focus(); }
});
$('song-heading-edit').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('song-title-input').value.trim();
  const subtitle = $('song-subtitle-input').value.trim();
  if (!name) return;
  closeSongHeadingEdit();
  update(() => { project.name = name; project.subtitle = subtitle; });
  $('rename-project').focus();
});
$('open').addEventListener('click', fileDialog);
$('save').addEventListener('click', saveSnapshot);
$('export').addEventListener('click', exportDialog);
$('help').addEventListener('click', showGuide);
$('close-dialog').addEventListener('click', () => $('dialog').close());
$('import-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const incoming = projectFromJSON(JSON.parse(await file.text()));
    loadProject(incoming);
    $('dialog').close();
    note('Imported ' + incoming.name + '.');
  } catch (error) {
    note(error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message);
  } finally {
    event.target.value = '';
  }
});

document.addEventListener('keydown', event => {
  if ($('dialog').open || event.altKey || event.target.closest('.panel-divider')) return;
  const editing = event.target.matches('input:not([readonly]), textarea, select, [contenteditable=true]');
  const key = event.key.toLowerCase();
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
  const voiceHeight = Math.max(80, 106 - difference);
  const mixHeight = voiceHeight + difference;
  const mixValue = mixHeight + 'px', voiceValue = voiceHeight + 'px';
  if (panels.style.getPropertyValue('--note-bar-height') !== mixValue) panels.style.setProperty('--note-bar-height',mixValue);
  if (panels.style.getPropertyValue('--voice-scope-height') !== voiceValue) panels.style.setProperty('--voice-scope-height',voiceValue);
}
const panelSplitter = installPanelSplitter(document.querySelector('.panels'),$('panel-grip'),$('force-side-by-side'),()=>({voices:VOICES.length,macro:tab==='macro'}));
const barObserver = new ResizeObserver(alignSideBySide);
for (const el of [$('grid-scroll'), $('editor-controls'), $('note-options'), $('rain-voices'), $('tracker'), document.querySelector('.editor-head'), document.querySelector('.rain .panel-head')]) barObserver.observe(el);
window.addEventListener('resize', alignSideBySide);
updateAudioModeButton();
render();
writeDraft();

// GOB Configurator v2 — Vue 3 App
// Reactive state, live pricing, drawing preview, email drafting

import { initPricing, calculatePrice, formatPrice, paidDirectlyItems, partitionSummary, isLargeBuilding, roomSchedule, ROOM_KINDS, roofInfo } from './pricing.js?v=17';
import { generateDrawing, generateSitePlan, isFurniture } from './drawing-engine.js?v=72';
import { generateQuotePDF, generateCombinedPDF } from './quote/generator.js?v=8';
import { exportDrawingPDF, cleanSvgForOutput } from './drawing-pdf/export.js?v=3';
import { initComponentDrag } from './ui/component-drag.js?v=2';
import { initPlanEditor, finishDraft } from './ui/plan-editor.js?v=3';
import { newDesignId, initFirebase, isFirebaseReady, saveDesign, updateDesign, listDesigns, loadDesign, deleteDesign, listHistory, restoreHistoryEntry } from './cloud-storage.js?v=8';
import { copyRichText } from './email/rich-copy.js';
import { buildPremiumBom, USE_TAGS } from './bom/premium-bom.js?v=61';
import { buildConstructionDrawings } from './construction.js?v=26';
import { loadCatalogue, saveCatalogue, joinBom, buildOrders, catalogueEmptyMaterial, SUPPLY_MODES, stageFor } from './bom/orders.js?v=42';
import { gmailConfigured, gmailSignedInAs, sendEmail } from './bom/gmail-send.js?v=1';
import { computeLabour, DEFAULT_DAY_RATE } from './bom/labour.js?v=17';
import { emptyInstaller } from './bom/installers.js?v=2';
import { SENDER_EMAIL } from './google-config.js?v=2';
import { initAuth, authAvailable, signInWithGoogle, signInWithEmail, sendPasswordReset, signOut, userLabel, friendlyAuthError } from './auth.js?v=1';
import { listCustomers, getCustomer, saveCustomer, deleteCustomer, listNotes, addNote, deleteNote, listFiles, uploadFile, deleteFileRecord, setDesignCustomer, emptyCustomer, matchScore, PIPELINE, PROJECT_STATUSES, stageOf, stageName, projectStatusOf, updateProject, createProject, deleteProject, mergeDesignIntoProject, listTasks, addTask, updateTask, deleteTask, SOURCE_LABELS, BRANDS, standardProjectName, isStandardName } from './crm.js?v=10';

const { createApp } = Vue;

// Format date string (YYYY-MM-DD from input[type=date]) to dd/mm/yy UK format
function formatDateUK(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

// Ensure loaded state has all required nested objects (backwards compat with older saves)
function ensureStateDefaults(state) {
  if (!state.externalFeatures) state.externalFeatures = [];
  if (!state.labour) state.labour = { dayRate: DEFAULT_DAY_RATE, extraDays: 0, extraDaysLabel: '', otherSubcontract: 0, otherSubcontractLabel: '' };
  if (state.labour.extraDays === undefined) { state.labour.extraDays = 0; state.labour.extraDaysLabel = ''; }
  if (!state.installer) state.installer = { name: '', email: '', phone: '', agreedPrice: '', daysOverride: '', startDate: '', endDate: '', notes: '' };
  if (!state.bomOverrides) state.bomOverrides = {};
  if (state.quotePriceOverride === undefined) state.quotePriceOverride = '';
  if (!state.orderNotes) state.orderNotes = {};
  if (!state.ordersSent) state.ordersSent = {};
  if (!state.orderStatus) state.orderStatus = {};
  if (!state.jobStatus) state.jobStatus = 'quote';
  if (!state.flooring) state.flooring = 'natural-oak';
  if (!state.featureWall) state.featureWall = 'none';
  if (!state.featureWalls) state.featureWalls = { front: false, left: false, right: false, rear: state.featureWall === 'rear' };
  if (state.featureWalls.rear) state.featureWall = 'rear'; else if (state.featureWall === 'rear') state.featureWalls.rear = true;
  if (!state.pirFloorRoof) state.pirFloorRoof = 75;
  if (!state.firringFrontMm) state.firringFrontMm = 70;
  if (!state.acUnits) state.acUnits = [];
  if (!state.drawingLabels) state.drawingLabels = [];
  if (!state.planning) state.planning = { required: false, reasons: [], customReason: '' };
  if (!state.planning.reasons) state.planning.reasons = [];
  if (!state.landscaping) state.landscaping = { required: false, reason: '' };
  if (!state.customNotes) state.customNotes = { quote: '', email: '', drawing: '', drawingNumber: '' };
  if (!state.straightPartition) state.straightPartition = { enabled: false, position: 2500, leftLabel: 'Office', rightLabel: 'Storage', hasDoor: true, doorPosition: 0.5, doorDirection: 'right' };
  if (!state.customer) state.customer = { name: '', address: '', number: '', email: '', date: '' };
  if (!state.site) state.site = {};
  if (!state.survey) state.survey = {};
  if (!state.discount) state.discount = { type: 'none', amount: 0, description: '' };
  if (!state.extras) state.extras = {};
  if (state.extras.doubleQuineticSwitch === undefined) state.extras.doubleQuineticSwitch = false;
  if (state.deckingDepth === undefined) state.deckingDepth = 400;
  if (state.customerId === undefined) state.customerId = '';
  if (!Array.isArray(state.customExtras)) state.customExtras = [];
  if (!Array.isArray(state.customDeductions)) state.customDeductions = [];
  if (!state.structuralExtras) state.structuralExtras = {};
  if (state.structuralExtras.epdmUpgrade === undefined) state.structuralExtras.epdmUpgrade = false;
  if (state.rooms) {
    for (const room of state.rooms) {
      if (room.labelOffsetX === undefined) room.labelOffsetX = 0;
      if (room.labelOffsetY === undefined) room.labelOffsetY = 0;
    }
  }
  if (!state.cladding) state.cladding = { front: 'anthracite-steel', left: 'anthracite-steel', right: 'anthracite-steel', rear: 'anthracite-steel' };
  if (!state.partitionRoom) state.partitionRoom = { enabled: false };
  if (!state.bathroom) state.bathroom = { enabled: false };
  if (!Array.isArray(state.partitions)) state.partitions = [];
  if (state.partitionsAcoustic === undefined) state.partitionsAcoustic = false; // internal walls drawn on the plan (multi-room / commercial)
  if (!Array.isArray(state.roomLabels)) state.roomLabels = [];
  for (const l of state.roomLabels) { // room kind drives the fit-out price; infer it for labels saved before kinds existed
    if (l && !l.kind) { const t = String(l.text || '').toLowerCase(); l.kind = /\bwc\b|toilet|loo/.test(t) ? 'wc' : /shower|bath/.test(t) ? 'shower' : /kitchen/.test(t) ? 'kitchenette' : /meeting|board/.test(t) ? 'meeting' : /reception/.test(t) ? 'reception' : /store|storage|cupboard/.test(t) ? 'store' : /corridor|hall|lobby/.test(t) ? 'corridor' : /office|studio|desk/.test(t) ? 'office' : 'other'; }
  }
  if (!state.roof || typeof state.roof !== 'object') state.roof = { type: 'flat', ridge: 'y', rise: 500, highSide: 'rear' }; // flat is the standard; dual/mono pitch optional
  if (!Array.isArray(state.siteObjects)) state.siteObjects = []; // existing buildings, parking, paths, trees around the building
  if (state.siteImage === undefined) state.siteImage = null; // background map / aerial photo (downscaled JPEG data URL)
  return state;
}

async function fetchJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Failed to load ${path}: ${r.statusText}`);
  return r.json();
}

createApp({
  data() {
    return {
      loaded: false,
      state: null,
      appData: {},

      // UI state
      showExportMenu: false,
      activeBottomTab: 'email',
      selectedEmailTemplate: 'quoteEmail',
      emailSubject: '',
      emailBody: '',

      // Plan editor (internal walls / doors / labels on the floor plan)
      planTool: 'select',
      planSelection: null,
      planSheet: 'building', // 'building' | 'site'
      mockup: { open: false, busy: false, images: [], prompt: '', error: '', credits: null, styleId: null, styleBusy: false },
      planZoom: { k: 1, x: 0, y: 0 },
      siteDraft: null, // path / fence being drawn point by point
      calib: null, // { pts:[{x,y},{x,y}], distance:'' } for scaling a background map
      nextCompId: 100,
      nextFeatureId: 1000,
      nextAcUnitId: 2000,
      nextLabelId: 3000,

      // Materials & Orders (premium BOM + supplier POs)
      catalogue: null,
      bomLines: [],
      orders: [],
      orderRef: '',
      bomStatus: '',
      catalogueOpen: false,
      suppliersOpen: false,
      catalogueFilter: '',
      catSaveStatus: '',
      // Full-page materials view
      supplyModes: SUPPLY_MODES,
      jobStatuses: [
        { value: 'quote', label: 'Quote' }, { value: 'deposit', label: 'Deposit paid' }, { value: 'ordered', label: 'Materials ordered' },
        { value: 'delivered', label: 'Delivered' }, { value: 'installing', label: 'Installing' }, { value: 'complete', label: 'Complete' },
        { value: 'cancelled', label: 'Cancelled' },
      ],
      jobsOpen: true,
      jobSearch: '',
      jobFilter: 'active',
      stockOpen: false,
      materialsPage: false,
      blankDesign: false,
      installerPage: false,
      // Staff login (Firebase Auth) - the app is hidden until a staff account is signed in
      user: null,
      authReady: false,
      loginEmail: '',
      loginPassword: '',
      loginError: '',
      loginBusy: false,
      // CRM (customers replace Insightly)
      customersPage: false,
      customers: [],
      customersLoading: false,
      customerSearch: '',
      customerFilter: 'all',
      currentCustomer: null,
      customerDraft: null,
      customerNotes: [],
      customerFiles: [],
      customerBusy: false,
      customerStatus: '',
      newNote: '',
      newNoteKind: 'note',
      showStageNotes: false,
      customerPickerQuery: '',
      customerPickerOpen: false,
      // Save status (designer)
      dirty: false,
      lastSavedAt: null,
      autoSaving: false,
      // Projects table (desktop overview)
      tableSort: { key: 'updatedAt', dir: 'desc' },
      projectGroup: '',
      sourceLabels: SOURCE_LABELS,
      // Phone layout: which designer pane is showing
      mobileTab: 'drawing',
      // Undo / redo (designer)
      undoCount: 0,
      redoCount: 0,
      // Quote edit history (project record)
      projectHistory: [],
      historyOpen: {},
      // Insightly-style record blades
      projectTab: 'details',
      designPreviews: {}, // design id -> { svg, summary } rendered from the saved state (project + contact pages)
      projectEdit: false,
      projectDescExpanded: false,
      customerTab: 'details',
      customerEdit: false,
      secOpen: {},
      newNoteOpen: false,
      // Tasks & reminders
      tasks: [],
      taskAssignees: ['Liam', 'Richard', 'Guillaume', 'Info Admin'],
      newTask: { title: '', due: '', assignee: '' },
      taskFilter: 'mine',
      showDoneTasks: false,
      // Home dashboard
      homePage: false,
      homeSearch: '',
      // Projects (Insightly-style pipeline over the designs collection)
      projectsPage: false,
      pipeline: PIPELINE,
      projectStatuses: PROJECT_STATUSES,
      projectSearch: '',
      projectFilter: 'open',
      cfgOpenState: {}, // design sidebar sections: key -> open? (missing = open)
      surveyPhotoBusy: false,
      // OFFLINE OUTBOX: saves made with no signal wait here (localStorage) and upload when the connection is back.
      outbox: [],
      outboxSyncing: false,
      online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      surveyPhotoCount: 0,
      projectBrand: 'gob', // Projects page shows one brand at a time: GOB (default) or Grannexe
      brands: BRANDS,
      projectSort: 'updated',
      currentProject: null,
      projectDraft: null,
      projectNotes: [],
      projectFiles: [],
      projectCustomer: null,
      projectBusy: false,
      projectStatus: '',
      projectNote: '',
      projectNoteKind: 'note',
      newProjectOpen: false,
      newProject: { name: '', quoteNumber: '', customerId: '', details: '', brand: 'gob' },
      newProjectQuery: '',
      printMode: 'pack',
      orderRefManual: false,
      labourOpen: true,
      installers: [],
      installersOpen: false,
      installersSaveStatus: '',
      defaultDayRate: DEFAULT_DAY_RATE,
      bomView: 'supplier',
      showDerivations: false,
      collapsed: {},
      // One-button ordering from Liam's Gmail
      gmailReady: gmailConfigured(),
      senderEmail: SENDER_EMAIL,
      sendReview: false,      // review step shown before the real send
      sending: false,
      sendLog: [],

      // Cloud saves
      cloudReady: false,
      cloudDesigns: [],
      currentCloudId: null,
      currentCloudName: '',
      cloudSaveName: '',
      cloudLoading: false,
      cloudError: null,
      cloudPanelOpen: true,

      // Survey extras checkboxes (mapped to state on apply)
      surveyExtras: {
        heating: false,
        externalSockets: false,
        upDownLights: false,
        partition: false,
        toilet: false,
        cat6: false,
        additionalSockets: false,
        tvMounting: false,
      },

      // Site sketch state
      sketchColour: '#333333',
      sketchLineWidth: 2,
      sketchCtx: null,
      isDrawing: false,

      // Static definitions
      buildingTypes: [
        'Garden Office Building',
        'Garden Room Building',
        'Garden Gym Building',
        'Garden Annexe Building',
        'Multi-Purpose Garden Building',
        'Garden Office/Gym Building',
      ],

      stepperExtras: [
        { key: 'heater', label: 'Panel heater', price: 495, max: 4 },
        { key: 'additionalSocket', label: 'Add. double socket', price: 60, max: 10 },
        { key: 'additionalSocketUsb', label: 'Add. socket w/ USB', price: 85, max: 10 },
        { key: 'additionalLightingZone', label: 'Add. lighting zone', price: 125, max: 6 },
        { key: 'cat6Point', label: 'CAT6 point', price: 45, max: 10 },
      ],
    };
  },

  computed: {
    filteredCustomers() {
      const q = (this.customerSearch || '').trim().toLowerCase();
      let list = this.customers;
      if (this.customerFilter === 'projects') list = list.filter((c) => this.projectCountFor(c.id) > 0);
      if (this.customerFilter === 'active') { const act = new Set(this.cloudDesigns.filter((d) => d.customerId && !['complete', 'cancelled'].includes(d.jobStatus)).map((d) => d.customerId)); list = list.filter((c) => act.has(c.id)); }
      if (!q) return list;
      const terms = q.split(/\s+/).filter(Boolean);
      return list.filter((c) => { const b = c.searchBlob || ''; return terms.every((t) => b.includes(t)); });
    },
    projectTable() {
      let list = this.filteredProjects;
      if (this.projectGroup) { const g = this.pipelineGroups.find((x) => x.key === this.projectGroup); if (g) list = list.filter((j) => { const s = stageOf(j); return s >= g.from && s <= g.to; }); }
      const { key, dir } = this.tableSort; const m = dir === 'asc' ? 1 : -1;
      const val = (j) => key === 'stage' ? stageOf(j) : key === 'quoteNumber' ? String(j.quoteNumber || '') : key === 'updatedAt' ? (j.updatedAt || 0) : key === 'installStart' ? (j.installStart || '') : key === 'quoteTotal' ? (j.quoteTotal || 0) : String(j[key] || '');
      return [...list].sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'number' && typeof y === 'number') ? (x - y) * m : String(x).localeCompare(String(y), undefined, { numeric: true }) * m; });
    },
    tidyUp() {
      const out = [];
      const noCust = this.cloudDesigns.filter((j) => !j.customerId);
      if (noCust.length) out.push({ key: 'nocust', label: `${noCust.length} project${noCust.length === 1 ? '' : 's'} not linked to a contact`, items: noCust.map((j) => ({ id: j.id, text: this.projectTitle(j) })) });
      const isOpen = (j) => !['complete', 'cancelled'].includes(j.jobStatus) && stageOf(j) >= 2; // projects only, not quotes
      const noQuote = this.cloudDesigns.filter((j) => isOpen(j) && !/^(QB)?\d{3,5}$/.test(String(j.quoteNumber || '')));
      if (noQuote.length) out.push({ key: 'noquote', label: `${noQuote.length} open project${noQuote.length === 1 ? '' : 's'} without a real quote number`, items: noQuote.map((j) => ({ id: j.id, text: this.projectTitle(j) })) });
      const noDraw = this.cloudDesigns.filter((j) => !j.hasState && isOpen(j));
      if (noDraw.length) out.push({ key: 'nodraw', label: `${noDraw.length} open project${noDraw.length === 1 ? '' : 's'} with no drawing yet`, items: noDraw.map((j) => ({ id: j.id, text: this.projectTitle(j) })) });
      const byC = {}; for (const j of this.cloudDesigns) if (j.customerId && j.hasState) (byC[j.customerId] = byC[j.customerId] || []).push(j);
      const multi = Object.values(byC).filter((v) => v.length > 1);
      if (multi.length) out.push({ key: 'multi', label: `${multi.length} contact${multi.length === 1 ? '' : 's'} with more than one drawing (revisions?)`, items: multi.map((v) => ({ id: v[0].id, text: v.map((j) => this.projectTitle(j)).join(' / ') })) });
      return out;
    },
    filteredProjects() {
      const q = (this.projectSearch || '').trim().toLowerCase();
      let list = this.cloudDesigns.filter((j) => this.brandOf(j) === this.projectBrand);
      const live = (j) => !['complete', 'cancelled'].includes(j.jobStatus);
      if (this.projectFilter === 'open') list = list.filter((j) => live(j) && stageOf(j) >= 2);
      else if (this.projectFilter === 'quotes') list = list.filter((j) => live(j) && stageOf(j) <= 1);
      else if (this.projectFilter === 'complete') list = list.filter((j) => j.jobStatus === 'complete');
      else if (this.projectFilter === 'cancelled') list = list.filter((j) => j.jobStatus === 'cancelled');
      if (q) {
        const terms = q.split(/\s+/).filter(Boolean);
        list = list.filter((j) => { const b = [j.name, j.ref, j.customer, j.address, j.quoteNumber, j.dimensions, j.details].filter(Boolean).join(' ').toLowerCase(); return terms.every((t) => b.includes(t)); });
      }
      const sorted = [...list];
      if (this.projectSort === 'stage') sorted.sort((a, b) => stageOf(b) - stageOf(a) || (b.updatedAt || 0) - (a.updatedAt || 0));
      else if (this.projectSort === 'name') sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      else if (this.projectSort === 'quote') sorted.sort((a, b) => String(b.quoteNumber || '').localeCompare(String(a.quoteNumber || ''), undefined, { numeric: true }));
      else sorted.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return sorted;
    },
    designerView() { return !this.homePage && !this.projectsPage && !this.customersPage && !this.materialsPage && !this.installerPage; },
    pageTitle() {
      if (this.homePage) return 'Home';
      if (this.projectsPage) return this.currentProject ? 'Projects · ' + this.projectTitle(this.currentProject) : 'Projects';
      if (this.customersPage) return this.currentCustomer && this.currentCustomer.name ? 'Contacts · ' + this.currentCustomer.name : 'Contacts';
      if (this.installerPage) return 'Installer pack · ' + (this.state.customer && this.state.customer.name || 'Unnamed job');
      if (this.materialsPage) return 'Materials & orders · ' + (this.state.customer && this.state.customer.name || 'Unnamed job');
      return 'Designer & quote' + (this.state.customer && this.state.customer.name ? ' · ' + this.state.customer.name : '');
    },
    constructionSheets() {
      if (!this.installerPage || !this.state || !this.state.width) return [];
      try { return buildConstructionDrawings(this.state, { ...this.appData.components?.doors, ...this.appData.components?.windows }); }
      catch (e) { console.error('construction drawings', e); return []; }
    },
    projectUpcoming() { return this.taskListFor('project').filter((t) => !t.done); },
    projectPast() { return this.activityRows(this.projectNotes, this.tasks.filter((t) => this.currentProject && t.projectId === this.currentProject.id)); },
    customerUpcoming() { return this.taskListFor('customer').filter((t) => !t.done); },
    customerPast() { return this.activityRows(this.customerNotes, this.tasks.filter((t) => this.currentCustomer && t.customerId === this.currentCustomer.id)); },
    homeTasks() {
      const me = (this.userName() || '').toLowerCase();
      let list = this.tasks.filter((t) => !t.done);
      if (this.taskFilter === 'mine') list = list.filter((t) => !t.assignee || t.assignee.toLowerCase().startsWith(me));
      return list.sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 20);
    },
    overdueCount() { const today = new Date().toISOString().slice(0, 10); return this.tasks.filter((t) => !t.done && t.due && t.due < today).length; },
    pipelineGroups() {
      const open = this.cloudDesigns.filter((j) => !['complete', 'cancelled'].includes(j.jobStatus));
      const groups = [
        { key: 'quote', label: 'Quotes', from: 0, to: 1 }, { key: 'deposit', label: 'Deposit & design', from: 2, to: 8 },
        { key: 'ordering', label: 'Ordering', from: 9, to: 12 }, { key: 'delivery', label: 'Delivery', from: 13, to: 14 },
        { key: 'install', label: 'Installing', from: 15, to: 16 }, { key: 'closing', label: 'Invoicing & review', from: 17, to: 18 },
      ];
      return groups.map((g) => ({ ...g, stages: g.from === g.to ? `stage ${g.from}` : `stages ${g.from}-${g.to}`, count: open.filter((j) => { const s = stageOf(j); return s >= g.from && s <= g.to; }).length }));
    },
    completedThisYear() {
      const y = new Date().getFullYear();
      return this.cloudDesigns.filter((j) => j.jobStatus === 'complete' && ((j.insightly && j.insightly.completed && j.insightly.completed.startsWith(String(y))) || (!(j.insightly && j.insightly.completed) && j.updatedAt && j.updatedAt.getFullYear() === y))).length;
    },
    upcoming() {
      const now = Date.now() - 86400000, end = Date.now() + 14 * 86400000, out = [];
      for (const j of this.cloudDesigns) {
        if (['complete', 'cancelled'].includes(j.jobStatus)) continue;
        const add = (d, what) => { const t = new Date(d); if (!isNaN(t) && t >= now && t <= end) out.push({ key: j.id + what, id: j.id, name: this.projectTitle(j), date: t, what }); };
        if (j.installStart) add(j.installStart, 'Delivery & install start' + (j.installerName ? ' · ' + j.installerName : ''));
        if (j.installEnd) add(j.installEnd, 'Install finish');
        for (const d of j.deliveries || []) if (d.date) add(d.date, `${d.supplier} delivery${d.status ? ' · ' + d.status : ''}`);
      }
      return out.sort((a, b) => a.date - b.date).slice(0, 12);
    },
    staleProjects() {
      const cutoff = Date.now() - 14 * 86400000;
      return this.cloudDesigns.filter((j) => !['complete', 'cancelled'].includes(j.jobStatus) && (!j.updatedAt || j.updatedAt < cutoff)).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0)).slice(0, 8);
    },
    recentProjects() { return [...this.cloudDesigns].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 8); },
    homeResults() {
      const q = (this.homeSearch || '').trim().toLowerCase();
      if (!q) return [];
      const terms = q.split(/\s+/);
      const cs = this.customers.filter((c) => terms.every((t) => (c.searchBlob || '').includes(t))).slice(0, 5).map((c) => ({ key: 'c' + c.id, type: 'customer', id: c.id, label: c.name, sub: [c.postcode, c.email].filter(Boolean).join(' · ') }));
      const ps = this.cloudDesigns.filter((j) => terms.every((t) => [j.name, j.ref, j.customer, j.address, j.quoteNumber].filter(Boolean).join(' ').toLowerCase().includes(t))).slice(0, 6).map((j) => ({ key: 'p' + j.id, type: 'project', id: j.id, label: this.projectTitle(j), sub: [j.customer, stageName(stageOf(j))].filter(Boolean).join(' · ') }));
      return [...ps, ...cs];
    },
    attachableDesigns() {
      const j = this.currentProject;
      if (!j || j.hasState || !j.customerId) return [];
      return this.cloudDesigns.filter((d) => d.id !== j.id && d.hasState && d.customerId === j.customerId);
    },
    /** A PROJECT starts when the holding deposit is received (stage 2). Stage 1 is a quote, not a project (Liam 19 Sep). */
    projectCounts() {
      const mine = this.cloudDesigns.filter((j) => this.brandOf(j) === this.projectBrand);
      const c = { all: mine.length, open: 0, quotes: 0, complete: 0, cancelled: 0, gob: 0, grannexe: 0 };
      for (const j of this.cloudDesigns) c[this.brandOf(j)]++;
      for (const j of mine) { if (j.jobStatus === 'complete') c.complete++; else if (j.jobStatus === 'cancelled') c.cancelled++; else if (stageOf(j) <= 1) c.quotes++; else c.open++; }
      return c;
    },
    newProjectCustomerResults() {
      const q = (this.newProjectQuery || '').trim().toLowerCase();
      if (!q) return [];
      const terms = q.split(/\s+/);
      return this.customers.filter((c) => terms.every((t) => (c.searchBlob || '').includes(t))).slice(0, 8);
    },
    customerProjects() {
      const c = this.currentCustomer;
      if (!c || !c.id) return [];
      return this.cloudDesigns.filter((d) => d.customerId === c.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    designCustomer() {
      const id = this.state && this.state.customerId;
      return id ? this.customers.find((c) => c.id === id) || null : null;
    },
    customerPickerResults() {
      const q = (this.customerPickerQuery || '').trim().toLowerCase();
      const cust = this.state.customer || {};
      let list = this.customers;
      if (q) { const terms = q.split(/\s+/); list = list.filter((c) => terms.every((t) => (c.searchBlob || '').includes(t))); }
      else if (cust.name || cust.email) { list = list.map((c) => ({ c, s: matchScore(c, cust) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.c); }
      return list.slice(0, 8);
    },
    bomMaterialCost() {
      return (this.bomLines || []).reduce((sum, l) => sum + (l.lineCost || 0), 0);
    },
    /** The drawing SVG for the printable packs. The design canvas already holds
     *  the same SVG (hidden), and fills like url(#grad) resolve to the FIRST
     *  matching id in the document - a hidden element paints nothing, so the
     *  pack copy came out as white boxes. Suffix every id in this copy. */
    packDrawingSvg() {
      const svg = this.drawingSvg || '';
      return svg
        .replace(/id="([^"]+)"/g, 'id="$1-pk"')
        .replace(/url\(#([^)]+)\)/g, 'url(#$1-pk)')
        .replace(/href="#([^"]+)"/g, 'href="#$1-pk"');
    },
    jobSummary() {
      const s = this.state;
      const c = s.cladding || {};
      const pretty = (v) => (v || '').replace(/-/g, ' ');
      const sides = [c.left, c.right].map(pretty).filter(Boolean);
      const sidesTxt = sides.length && sides[0] === sides[1] ? `sides ${sides[0]}` : `left ${pretty(c.left)}, right ${pretty(c.right)}`;
      const canopy = s.tier === 'signature' && s.hasCanopy !== false ? ` + ${((s.overhangDepth || 400) / 1000).toFixed(1)}m canopy/decking` : '';
      const corners = s.tier === 'signature' ? ` · corners ${s.cornerLeft || 'open'}/${s.cornerRight || 'open'}` : '';
      return `${(s.width / 1000).toFixed(1)}m × ${(s.depth / 1000).toFixed(1)}m × ${(s.height / 1000).toFixed(2).replace(/0$/, '')}m external${canopy} · ${s.tier || 'signature'} · front ${pretty(c.front)}, ${sidesTxt}${corners} · ${s.foundationType === 'ground-screw' || s.foundationType === 'hybrid' ? 'ground screws' : s.foundationType === 'concrete-pile' ? 'concrete blocks + Postcrete' : 'pedestals on existing base'}`;
    },
    labour() {
      if (!this.state) return { dayRate: DEFAULT_DAY_RATE, install: { lines: [], total: 0, days: 0 }, electrician: { lines: [], total: 0 }, subcontract: { lines: [], total: 0, needsPlumber: false }, total: 0 };
      const defs = { ...(this.appData.components?.doors || {}), ...(this.appData.components?.windows || {}) };
      return computeLabour(this.state, defs);
    },
    /** Installer agreement figures: override or the computed install-team total. */
    installerDeal() {
      const inst = this.state.installer || {};
      const computedFee = this.labour.install.total;
      const computedDays = Math.round(this.labour.install.days * 2) / 2;
      const fee = inst.agreedPrice > 0 ? Number(inst.agreedPrice) : computedFee;
      const days = inst.daysOverride > 0 ? Number(inst.daysOverride) : computedDays;
      return { fee, days, computedFee, computedDays, overridden: inst.agreedPrice > 0, half: Math.round(fee / 2) };
    },
    bomSummary() {
      const lines = this.bomLines || [];
      const materialCost = this.bomMaterialCost;
      const engineIncVat = this.price?.totalIncVat || 0;
      const override = Number(this.state?.quotePriceOverride || 0);
      const quoteIncVat = override > 0 ? override : engineIncVat;
      const quoteExVat = quoteIncVat / 1.2;
      const labourCost = this.installerDeal.fee + this.labour.electrician.total + this.labour.subcontract.total;
      const installPrice = this.price?.installation || 0;
      const margin = Math.round((quoteExVat - materialCost - labourCost) * 100) / 100;
      const sups = new Set(lines.filter((l) => l.inCatalogue && !l.inStock).map((l) => l.supplier || 'NO SUPPLIER SET'));
      return {
        materialCost, quoteIncVat, quoteExVat, margin, labourCost, installPrice, engineIncVat, overridden: override > 0,
        marginPct: quoteExVat > 0 ? (margin / quoteExVat) * 100 : 0,
        lines: lines.length,
        inStock: lines.filter((l) => l.inStock).length,
        suppliers: sups.size,
        sent: (this.orders || []).filter((o) => o.sentAt).length,
        noEmail: (this.orders || []).filter((o) => !o.supplier?.email).length,
        notInCatalogue: lines.filter((l) => !l.inCatalogue).length,
        missingCost: lines.filter((l) => l.inCatalogue && !(l.unitCost > 0) && !/Site equipment/.test(l.material?.category || '')).length,
      };
    },
    supplierSections() {
      const groups = new Map();
      for (const l of this.bomLines || []) {
        const supplier = l.inCatalogue ? (l.supplier || 'NO SUPPLIER SET') : 'NOT IN CATALOGUE';
        const stage = l.stage === 'week2' ? 'week2' : '';
        const key = supplier + (stage ? '\u0000' + stage : '');
        if (!groups.has(key)) groups.set(key, { supplier, stage, lines: [] });
        groups.get(key).lines.push(l);
      }
      // A supplier with a 2nd delivery (week 2: plastering + decorating) is shown as
      // two sections, "1st delivery" and "2nd delivery", each with its own order (Liam 19 Sep).
      const split = new Set([...groups.values()].filter((g) => g.stage).map((g) => g.supplier));
      const supByName = new Map((this.catalogue?.suppliers || []).map((sp) => [sp.name.toLowerCase(), sp]));
      const secs = [...groups.values()].map(({ supplier, stage, lines }) => {
        lines.sort((a, b) => this.loadOrder(a) - this.loadOrder(b) || (a.material?.category || '').localeCompare(b.material?.category || '') || a.name.localeCompare(b.name));
        const sup = supByName.get(supplier.toLowerCase()) || null;
        const orders = (this.orders || []).filter((o) => o.supplierName === supplier && (o.stage || '') === stage);
        const name = stage ? `${supplier} · 2nd delivery (week 2: plastering + decorating)` : split.has(supplier) ? `${supplier} · 1st delivery` : supplier;
        return {
          name, supplierName: supplier, stage, lines, supplier: sup, email: sup?.email || '',
          subtotal: lines.reduce((t, l) => t + (l.lineCost || 0), 0),
          destinations: [...new Set(lines.map((l) => l.destination))],
          orders,
          allSent: orders.length > 0 && orders.every((o) => o.sentAt),
          stockCount: lines.filter((l) => l.inStock).length,
          toOrder: lines.filter((l) => !l.inStock).length,
          status: orders.length === 0 ? 'nothing-to-order' : orders.every((o) => o.status === 'delivered') ? 'delivered' : orders.every((o) => o.status) ? 'ordered' : 'not-ordered',
        };
      });
      // Same order as the designer's job pack: Kingspan, builders merchant, GAP,
      // Montravia, Spectral, Advanced Sealed Units, then the rest alphabetically;
      // no-supplier / not-in-catalogue buckets last.
      const PRIORITY = ['Kingspan', 'Builders merchant', 'Local timber merchant', 'GAP', 'Montravia', 'Spectral', 'Advanced Sealed Units'];
      const rank = (n) => (n === 'NOT IN CATALOGUE' ? 200 : n === 'NO SUPPLIER SET' ? 100 : PRIORITY.indexOf(n) >= 0 ? PRIORITY.indexOf(n) : 50);
      return secs.sort((a, b) => rank(a.supplierName) - rank(b.supplierName) || a.supplierName.localeCompare(b.supplierName) || (a.stage ? 1 : 0) - (b.stage ? 1 : 0));
    },
    /** Logistics split for the printed pack: straight-to-site deliveries by
     *  supplier vs what the factory must load (factory deliveries + stock). */
    /** Saved jobs for the board (metadata only, from Firestore). */
    jobBoard() {
      const q = this.jobSearch.trim().toLowerCase();
      const done = new Set(['complete']);
      return (this.cloudDesigns || [])
        .filter((j) => this.jobFilter === 'all' || (this.jobFilter === 'active' ? !done.has(j.jobStatus) : j.jobStatus === this.jobFilter))
        .filter((j) => !q || [j.ref, j.name, j.customer, j.address, j.quoteNumber, j.installerName].join(' ').toLowerCase().includes(q));
    },
    /** Upcoming deliveries + installs across ALL saved jobs, next 21 days + overdue. */
    calendar() {
      const items = [];
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const horizon = new Date(today); horizon.setDate(horizon.getDate() + 21);
      const push = (job, date, label, kind, status) => {
        const d = date ? new Date(date) : null;
        if (!d || isNaN(d)) return;
        if (d > horizon) return;
        items.push({ job, date: d, label, kind, status, overdue: d < today && status !== 'delivered' });
      };
      for (const j of this.cloudDesigns || []) {
        if (j.jobStatus === 'complete') continue;
        for (const dl of j.deliveries || []) push(j, dl.date, `${dl.supplier}`, 'delivery', dl.status);
        if (j.installStart) push(j, j.installStart, `Install starts${j.installerName ? ' - ' + j.installerName : ''}`, 'install', '');
      }
      // current unsaved job too
      if (this.state) {
        const cur = { ref: this.orderRef, customer: this.state.customer?.name || '', id: this.currentCloudId, current: true };
        for (const o of this.orders || []) { const n = this.orderNoteFor(o.noteKey || o.supplierName); if (n.delivery) push(cur, n.delivery, o.supplierName + (o.stage ? ' (week 2)' : ''), 'delivery', o.status); }
      }
      const seen = new Set();
      return items.filter((i) => { const k = `${i.job.id || 'cur'}|${i.kind}|${i.label}|${i.date.toDateString()}`; if (seen.has(k)) return false; seen.add(k); return true; })
        .sort((a, b) => a.date - b.date);
    },
    /** Stock ledger for kit items: have / min from the catalogue, needed by this job. */
    stockLedger() {
      const cat = this.catalogue;
      if (!cat) return [];
      const need = new Map((this.bomLines || []).filter((l) => l.inStock).map((l) => [l.name, l]));
      return cat.materials
        .filter((m) => (m.supply || (m.inStock ? 'stock' : '')) === 'stock' && !/Site equipment/.test(m.category || ''))
        .map((m) => {
          const line = need.get(m.name);
          const st = m.stock || { have: null, min: null };
          const needBoxes = line ? line.orderQty : 0;
          const unit = m.orderUnit || m.unit;
          const shortAfter = st.have !== null && st.have !== undefined && st.have !== '' ? Number(st.have) - needBoxes : null;
          return { m, name: m.name, category: m.category, unit, have: st.have ?? '', min: st.min ?? '', needBoxes, needQty: line ? line.qty : 0, needUnit: line ? line.unit : '',
            low: shortAfter !== null && st.min !== null && st.min !== '' && shortAfter < Number(st.min), short: shortAfter !== null && shortAfter < 0 };
        })
        .sort((a, b) => (b.short - a.short) || (b.low - a.low) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    },
    logistics() {
      const lines = this.bomLines || [];
      const bySup = (arr) => {
        const m = new Map();
        for (const l of arr) { const sup = l.inCatalogue ? (l.supplier || 'No supplier set') : 'Not in catalogue'; const k = sup + (l.stage === 'week2' ? '\u0000week2' : ''); if (!m.has(k)) m.set(k, { sup, stage: l.stage === 'week2' ? 'week2' : '', lines: [] }); m.get(k).lines.push(l); }
        const split = new Set([...m.values()].filter((g) => g.stage).map((g) => g.sup));
        // Designer job-pack order: Kingspan, builders merchant, GAP, Montravia, Spectral, ASU, then alphabetical;
        // a supplier with a week-2 delivery is listed as two deliveries (1st / 2nd).
        const PRIORITY = ['Kingspan', 'Builders merchant', 'Local timber merchant', 'GAP', 'Montravia', 'Spectral', 'Advanced Sealed Units'];
        const rank = (n) => (PRIORITY.indexOf(n) >= 0 ? PRIORITY.indexOf(n) : 50);
        return [...m.values()].map(({ sup, stage, lines: ls }) => ({ name: stage ? `${sup} · 2nd delivery (week 2)` : split.has(sup) ? `${sup} · 1st delivery` : sup, sup, stage, lines: ls.sort((a, b) => this.loadOrder(a) - this.loadOrder(b) || (a.material?.category || '').localeCompare(b.material?.category || '')) }))
          .sort((a, b) => rank(a.sup) - rank(b.sup) || a.sup.localeCompare(b.sup) || (a.stage ? 1 : 0) - (b.stage ? 1 : 0));
      };
      const toSite = lines.filter((l) => !l.inStock && l.destination !== 'factory');
      const factory = lines.filter((l) => l.inStock || l.destination === 'factory');
      return {
        toSite: bySup(toSite),
        factoryDelivered: bySup(factory.filter((l) => !l.inStock)),
        fromStock: factory.filter((l) => l.inStock).sort((a, b) => (a.material?.category || '').localeCompare(b.material?.category || '')),
        // stock items grouped by category (Installation kit, Electrical kit, Site equipment...) - Liam 2026-09-06
        fromStockByCategory: (() => {
          const m = new Map();
          for (const l of factory.filter((l) => l.inStock)) { const k = l.material?.category || 'Other'; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
          const order = ['Installation kit', 'Electrical kit', 'Site equipment (returns to factory)'];
          return [...m.entries()].map(([name, ls]) => ({ name, lines: ls.sort((x, y) => (this.useTag(x) || '').localeCompare(this.useTag(y) || '') || x.name.localeCompare(y.name)) }))
            .sort((x, y) => (order.indexOf(x.name) >= 0 ? order.indexOf(x.name) : 50) - (order.indexOf(y.name) >= 0 ? order.indexOf(y.name) : 50) || x.name.localeCompare(y.name));
        })(),
        counts: { toSite: toSite.length, factory: factory.length },
      };
    },
    categorySections() {
      const groups = new Map();
      for (const l of this.bomLines || []) {
        const key = l.material?.category || 'Other';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(l);
      }
      return [...groups.entries()].map(([name, lines]) => ({
        name, lines, subtotal: lines.reduce((t, l) => t + (l.lineCost || 0), 0),
      })).sort((a, b) => a.name.localeCompare(b.name));
    },
    filteredCatalogue() {
      if (!this.catalogue) return [];
      const f = (this.catalogueFilter || '').toLowerCase();
      if (!f) return this.catalogue.materials;
      return this.catalogue.materials.filter((mt) => (mt.name + ' ' + mt.category + ' ' + mt.supplier).toLowerCase().includes(f));
    },
    price() {
      if (!this.state || !this.appData.prices) return null;
      return calculatePrice(this.state);
    },

    drawingSvg() {
      if (!this.state || !this.appData.components) return '';
      const ui = { selection: this.planSelection, calib: this.calib };
      if (this.planSheet === 'site') return generateSitePlan(this.state, this.appData.components, this.appData.cladding, ui);
      return generateDrawing(this.state, this.appData.components, this.appData.cladding, ui);
    },

    doorTypes() {
      return Object.fromEntries(Object.entries(this.appData.components?.doors || {}).filter(([, d]) => !d.hidden));
    },

    windowTypes() {
      return Object.fromEntries(Object.entries(this.appData.components?.windows || {}).filter(([, d]) => !d.hidden));
    },

    claddingTypes() {
      return this.appData.cladding?.types || {};
    },

    emailBodyHtml() {
      if (!this.emailBody) return '';
      // Escape HTML entities first, then linkify URLs
      const escaped = this.emailBody
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return escaped.replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" target="_blank" rel="noopener" style="color:#29A9B9;">$1</a>'
      );
    },

    // Sorted cladding types: composite first, then others, "other" at bottom
    sortedCladdingTypes() {
      const types = this.appData.cladding?.types || {};
      const sorted = {};
      // Add composite options first
      for (const [key, value] of Object.entries(types)) {
        if (key.startsWith('composite-')) sorted[key] = value;
      }
      // Add all other types except "other"
      for (const [key, value] of Object.entries(types)) {
        if (!key.startsWith('composite-') && key !== 'other') sorted[key] = value;
      }
      // Add "other" at the end
      if (types.other) sorted.other = types.other;
      return sorted;
    },
  },

  watch: {
    // AUTOSAVE: the current design is written to localStorage on every change,
    // so a reload (or a crash) never loses an unsaved job.
    state: {
      deep: true,
      handler() {
        if (!this.state || this._restoring) return;
        if (!this._applyingHistory) {
          clearTimeout(this._undoTimer);
          this._undoTimer = setTimeout(() => this.pushUndo(), 350);
        }
        if (!this._justSaved) this.dirty = true;
        if (this.currentCloudId && this.cloudReady && !this._justSaved) {
          clearTimeout(this._autosaveTimer);
          this._autosaveTimer = setTimeout(() => this.autoSave(), 5000);
        }
        clearTimeout(this._draftTimer);
        this._draftTimer = setTimeout(() => {
          try { localStorage.setItem('gob-draft-v1', JSON.stringify({ state: this.state, cloudId: this.currentCloudId, cloudName: this.currentCloudName, orderRef: this.orderRef, at: Date.now() })); } catch (e) { /* ignore */ }
        }, 400);
      },
    },
    // Up/down lights and external sockets are priced from what is placed on the drawing
    // (one action instead of a stepper + a drawing button - Liam 20 Sep 2026).
    'state.externalFeatures': {
      deep: true,
      handler(feats) {
        if (!this.state || !this.state.extras || this._restoring) return;
        const lights = (feats || []).filter((f) => f.type === 'upDownLight').length;
        const sockets = (feats || []).filter((f) => f.type === 'socket').length;
        if (this.state.extras.upDownLight !== lights) this.state.extras.upDownLight = lights;
        if (this.state.extras.externalSocket !== sockets) this.state.extras.externalSocket = sockets;
      },
    },
    materialsPage() { this.syncUrl(); },
    installerPage() { this.syncUrl(); },
    currentCloudId() { this.syncUrl(); },
    'state.tier'(newTier, oldTier) {
      if (!this.appData.cladding) return;
      const defaults = this.appData.cladding.defaultByTier[newTier];
      if (defaults) {
        this.state.cladding.front = defaults.front;
      }
      // Reset canopy/decking to included only on a REAL switch from Classic (not when a
      // saved design loads - that was turning the canopy back on for no-canopy designs, 30 Sep 2026)
      if (newTier === 'signature' && oldTier === 'classic') {
        this.state.hasCanopy = true;
        this.state.hasDecking = true;
      }
    },
    activeBottomTab(newTab) {
      if (newTab === 'survey') {
        this.$nextTick(() => this.initSketch());
      }
    },
  },

  methods: {
    /* ───────────── STAFF LOGIN ───────────── */
    async afterLogin() {
      if (this._loggedIn) return;
      this._loggedIn = true;
      this.loginError = '';
      if (this.cloudReady) await this.refreshCloudDesigns();
      await this.restoreFromUrlOrDraft();
      if (this.cloudReady) { this.loadCustomers(); this.loadTasks(); }
      this.flushOutbox();
    },
    async loginGoogle() {
      this.loginBusy = true; this.loginError = '';
      try { await signInWithGoogle(); } catch (e) { this.loginError = friendlyAuthError(e); }
      this.loginBusy = false;
    },
    async loginEmailPassword() {
      if (!this.loginEmail || !this.loginPassword) { this.loginError = 'Enter your email and password.'; return; }
      this.loginBusy = true; this.loginError = '';
      try { await signInWithEmail(this.loginEmail, this.loginPassword); this.loginPassword = ''; }
      catch (e) { this.loginError = friendlyAuthError(e); }
      this.loginBusy = false;
    },
    async loginForgot() {
      if (!this.loginEmail) { this.loginError = 'Type your email first, then click Forgotten password.'; return; }
      try { await sendPasswordReset(this.loginEmail); this.loginError = 'Password reset email sent to ' + this.loginEmail; }
      catch (e) { this.loginError = friendlyAuthError(e); }
    },
    async logout() {
      try { localStorage.removeItem('gob-draft-v1'); } catch (e) { /* ignore */ }
      await signOut();
      window.location.href = window.location.pathname;
    },
    userName() { return userLabel(this.user); },

    /* ───────────── CRM: CUSTOMERS ───────────── */
    async loadCustomers() {
      if (!this.cloudReady) return;
      this.customersLoading = true;
      try { this.customers = await listCustomers(); }
      catch (e) { console.error('customers', e); this.customerStatus = 'Could not load customers: ' + e.message; }
      this.customersLoading = false;
    },
    async openCustomersPage(customerId) {
      this.materialsPage = false; this.installerPage = false; this.projectsPage = false; this.homePage = false; this.customersPage = true;
      if (!this.customers.length) await this.loadCustomers();
      if (customerId) await this.selectCustomer(customerId);
      this.syncUrl();
      window.scrollTo(0, 0);
    },
    closeCustomersPage() { this.customersPage = false; this.syncUrl(); },
    async selectCustomer(id) {
      const c = this.customers.find((x) => x.id === id) || (this.cloudReady ? await getCustomer(id) : null);
      if (!c) { this.customerStatus = 'Customer not found'; return; }
      this.currentCustomer = c;
      this.customerEdit = false; this.newNoteOpen = false;
      this.customerDraft = JSON.parse(JSON.stringify({ ...emptyCustomer(), ...c }));
      this.customerNotes = []; this.customerFiles = [];
      this.customerStatus = '';
      this.syncUrl();
      for (const j of this.customerProjects.slice(0, 3)) this.loadDesignPreview(j);
      try {
        const [notes, files] = await Promise.all([listNotes(id), listFiles(id)]);
        if (this.currentCustomer && this.currentCustomer.id === id) { this.customerNotes = notes; this.customerFiles = files; }
      } catch (e) { console.error('customer detail', e); }
    },
    /** Live (not complete/cancelled) projects already linked to a contact. */
    openProjectsForCustomer(customerId) { return this.cloudDesigns.filter((d) => d.customerId === customerId && !['complete', 'cancelled'].includes(d.jobStatus)); },
    /** New project form: jump to a blank contact form; saving it comes straight back here with the contact picked. */
    createContactForProject() {
      const guess = (this.newProject.name || '').replace(/^\s*\d{3,5}\s*-\s*/, '').split(/\s*-\s*/)[0].trim();
      this._returnToNewProject = { ...this.newProject };
      this.newProjectOpen = false;
      this.newCustomer(guess ? { name: guess } : {});
      this.customerStatus = 'Save the contact and you will be taken back to the new project form.';
    },
    newCustomer(prefill = {}) {
      this.currentCustomer = { id: null, name: '' };
      this.customerEdit = true; this.customerTab = 'details';
      this.customerDraft = { ...emptyCustomer(), ...prefill };
      this.customerNotes = []; this.customerFiles = [];
      this.customerStatus = '';
      this.customersPage = true; this.materialsPage = false; this.installerPage = false; this.projectsPage = false; this.homePage = false;
      this.syncUrl();
    },
    async saveCurrentCustomer() {
      if (!this.customerDraft) return;
      const d = this.customerDraft;
      if (!d.name && !d.lastName && !d.firstName) { this.customerStatus = 'Give the customer a name first'; return; }
      this.customerBusy = true;
      try {
        const id = await saveCustomer(this.currentCustomer && this.currentCustomer.id, d, this.userName());
        await this.loadCustomers();
        if (this._returnToNewProject) {
          const back = this._returnToNewProject; this._returnToNewProject = null;
          this.customerBusy = false;
          this.newProject = { ...back, customerId: id }; this.newProjectQuery = '';
          this.openProjectsPage(); this.newProjectOpen = true;
          this.notify('Contact saved - now create the project');
          return;
        }
        await this.selectCustomer(id);
        this.customerStatus = 'Saved';
        this.notify('Customer saved');
      } catch (e) { this.customerStatus = 'Save failed: ' + e.message; }
      this.customerBusy = false;
    },
    async removeCustomer() {
      const c = this.currentCustomer;
      if (!c || !c.id) return;
      if (this.customerProjects.length) { this.customerStatus = 'This customer has projects - unlink or delete those first'; return; }
      if (!confirm(`Delete customer "${c.name}"? Notes and documents go with it. This cannot be undone.`)) return;
      await deleteCustomer(c.id);
      this.currentCustomer = null; this.customerDraft = null;
      await this.loadCustomers();
      this.syncUrl();
    },
    async addCustomerNote() {
      const c = this.currentCustomer;
      const body = (this.newNote || '').trim();
      if (!c || !c.id || !body) return;
      this.customerBusy = true;
      try {
        await addNote(c.id, { body, kind: this.newNoteKind }, this.userName());
        this.newNote = '';
        this.customerNotes = await listNotes(c.id);
      } catch (e) { this.customerStatus = 'Note failed: ' + e.message; }
      this.customerBusy = false;
    },
    async removeCustomerNote(n) {
      const c = this.currentCustomer;
      if (!c || !c.id || !confirm('Delete this note?')) return;
      await deleteNote(c.id, n.id);
      this.customerNotes = this.customerNotes.filter((x) => x.id !== n.id);
    },
    async uploadCustomerFile(ev) {
      const c = this.currentCustomer;
      const files = Array.from((ev.target && ev.target.files) || []);
      if (!c || !c.id || !files.length) return;
      this.customerBusy = true;
      try {
        for (const f of files) await uploadFile(c.id, f, this.userName());
        this.customerFiles = await listFiles(c.id);
        this.notify(`${files.length} file${files.length === 1 ? '' : 's'} uploaded`);
      } catch (e) { this.customerStatus = 'Upload failed: ' + e.message; }
      this.customerBusy = false;
      if (ev.target) ev.target.value = '';
    },
    async removeCustomerFile(f) {
      const c = this.currentCustomer;
      if (!c || !c.id || !confirm(`Remove "${f.name}" from this customer?`)) return;
      try {
        if (f.storagePath && firebase.storage) await firebase.storage().ref(f.storagePath).delete().catch(() => {});
        await deleteFileRecord(c.id, f.id);
        this.customerFiles = this.customerFiles.filter((x) => x.id !== f.id);
      } catch (e) { this.customerStatus = 'Remove failed: ' + e.message; }
    },
    customerInitials(c) {
      const n = (c && c.name) || '';
      return n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
    },
    customerById(id) { return this.customers.find((c) => c.id === id) || null; },
    projectCountFor(customerId) { return this.cloudDesigns.filter((d) => d.customerId === customerId).length; },
    fmtDateTime(d) {
      if (!d) return '';
      const x = d instanceof Date ? d : new Date(d);
      if (isNaN(x)) return String(d);
      return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + x.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    },
    /** Open a project from the customer page: real designs load into the
     *  designer; legacy Insightly projects (no drawing yet) start a new design
     *  pre-filled from the customer, saved back into the same record. */
    async openCustomerProject(job, view = 'design') {
      if (job.legacy && !job.hasState) {
        const c = this.currentCustomer || {};
        // A drawing saved as its own project for the same customer (e.g. "Currer" drawn by
        // Guillaume while the Insightly project "4554 - Currer - East Grinstead" sat empty)?
        const sn = (x) => String(x || '').trim().toLowerCase().split(/\s+/).pop();
        const want = sn(c.name || job.customer);
        const match = want && want.length > 2 ? (this.cloudDesigns || []).find((d) => d.id !== job.id && d.hasState && !d.legacy && (d.customerId && d.customerId === job.customerId || sn(d.customer) === want || sn(d.name) === want)) : null;
        if (match && confirm(`This project has no drawing of its own.\n\nThe drawing "${match.name}"${match.updatedBy ? ' (' + match.updatedBy + ')' : ''} looks like the same customer. Attach it to this project?\n\nOK = attach it (the separate "${match.name}" entry is merged into this project)\nCancel = start a blank design`)) {
          try {
            await mergeDesignIntoProject(job.id, match.id);
            await this.refreshCloudDesigns();
            const merged = (this.cloudDesigns || []).find((d) => d.id === job.id) || { ...job, hasState: true };
            this.notify(`Attached "${match.name}" to ${job.name}`);
            return this.openCustomerProject(merged, view);
          } catch (e) { this.notify('Could not attach: ' + e.message); }
        }
        this.state = ensureStateDefaults(JSON.parse(JSON.stringify(this.appData.defaults || {})));
        this.blankDesign = true;
        this.bomLines = []; this.orders = [];
        this.state.customer = { ...(this.state.customer || {}), name: c.name || job.customer || '', address: [c.address, c.town, c.postcode].filter(Boolean).join(', ') || job.address || '', email: c.email || '', phone: c.phone || c.mobile || '', number: job.quoteNumber || '' };
        this.state.customerId = c.id || job.customerId || '';
        this.currentCloudId = job.id; this.currentCloudName = job.name;
        this.customersPage = false; this.materialsPage = false; this.installerPage = false;
        this.syncUrl();
        this.notify('Started a BLANK design for ' + job.name + ' (default building, nothing drawn yet) - Save keeps it on this project');
        return;
      }
      await this.loadFromCloud(job);
      this.customersPage = false;
      if (view === 'materials') { this.ensureLabourState(); await this.generateBom(); this.materialsPage = true; this.installerPage = false; }
      else { this.materialsPage = false; this.installerPage = false; }
      this.syncUrl();
      window.scrollTo(0, 0);
    },
    newDesignForCustomer() {
      const c = this.currentCustomer;
      if (!c || !c.id) return;
      this.newJob();
      this.state.customer = { ...(this.state.customer || {}), name: c.name || '', address: [c.address, c.town, c.postcode].filter(Boolean).join(', '), email: c.email || '', phone: c.phone || c.mobile || '' };
      this.state.customerId = c.id;
      this.customersPage = false;
      this.syncUrl();
      const open = this.openProjectsForCustomer(c.id);
      const empty = open.find((d) => !d.hasState);
      if (empty) this.notify(`This drawing will be saved into the existing project "${this.projectTitle(empty)}"`);
      else if (open.length) this.notify(`"${this.projectTitle(open[0])}" already has a drawing - saving this will add a new version to it`);
    },
    /** Design view: attach the open design to a customer record. */
    async linkDesignToCustomer(c) {
      this.state.customerId = c.id;
      const cust = this.state.customer || (this.state.customer = {});
      if (!cust.name) cust.name = c.name;
      if (!cust.address) cust.address = [c.address, c.postcode].filter(Boolean).join(', ');
      if (!cust.email) cust.email = c.email || '';
      if (!cust.phone) cust.phone = c.phone || c.mobile || '';
      this.customerPickerOpen = false; this.customerPickerQuery = '';
      if (this.currentCloudId) { try { await setDesignCustomer(this.currentCloudId, c.id); } catch (e) { /* saved on next Save */ } }
      this.notify('Linked to ' + c.name);
    },
    unlinkDesignCustomer() { this.state.customerId = ''; },
    async createCustomerFromDesign() {
      const cust = this.state.customer || {};
      if (!cust.name) { this.notify('Type the customer name first'); return; }
      const addr = String(cust.address || '');
      const pc = (addr.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i) || [''])[0].toUpperCase();
      try {
        const id = await saveCustomer(null, { name: cust.name, email: cust.email || '', phone: cust.phone || '', address: addr.replace(pc, '').replace(/[,\s]+$/, ''), postcode: pc, source: 'configurator' }, this.userName());
        await this.loadCustomers();
        await this.linkDesignToCustomer(this.customers.find((c) => c.id === id));
      } catch (e) { this.notify('Could not create customer: ' + e.message); }
    },
    fmt: formatPrice,

    // ─── Materials & Orders ───
    async ensureCatalogue() {
      if (!this.catalogue) this.catalogue = await loadCatalogue();
      return this.catalogue;
    },
    async generateBom() {
      await this.ensureCatalogue();
      const defs = { ...(this.appData.components?.doors || {}), ...(this.appData.components?.windows || {}) };
      const raw = buildPremiumBom(this.state, defs);
      if (!this.state.bomOverrides) this.state.bomOverrides = {};
      this.bomLines = joinBom(raw, this.catalogue, this.state.bomOverrides);
      // Order ref = SURNAME-QUOTENUMBER (Liam 2026-09-05), e.g. SMITH-4500.
      // Re-derived on every generate unless Liam has typed his own ref.
      if (!this.orderRefManual) this.orderRef = this.defaultOrderRef();
      this.rebuildOrders();
      this.bomStatus = `${this.bomLines.length} lines - material cost ${formatPrice(this.bomMaterialCost)}`;
    },
    rebuildOrders() {
      const open = new Set((this.orders || []).filter((o) => o.showEmail).map((o) => o.supplierName + o.destination));
      this.orders = buildOrders([...this.bomLines].map((l, i) => [l, i]).sort((a, b) => this.loadOrder(a[0]) - this.loadOrder(b[0]) || a[1] - b[1]).map((x) => x[0]), this.catalogue, {
        ref: this.orderRef,
        siteAddress: [this.state.customer?.name, this.state.customer?.address].filter(Boolean).join('\n'),
        supplierNotes: this.state.orderNotes || {},
      });
      for (const o of this.orders) o.showEmail = open.has(o.supplierName + o.destination);
      // Sent + ordered/delivered status for this job (saved in the design state).
      const sent = this.state.ordersSent || {};
      const st = this.state.orderStatus || {};
      for (const o of this.orders) {
        o.sentAt = sent[this.orderKey(o)]?.at || '';
        o.status = st[this.orderKey(o)]?.status || (o.sentAt ? 'ordered' : '');
        o.statusAt = st[this.orderKey(o)]?.at || o.sentAt || '';
      }
      // each line carries its order's status (for the table chips + logistics pack)
      const byKey = new Map(this.orders.map((o) => [`${o.supplierName}||${o.destination}||${o.stage || ''}`, o]));
      for (const l of this.bomLines) {
        const o = l.inStock ? null : byKey.get(`${l.supplier || 'NO SUPPLIER SET'}||${l.destination}||${stageFor(l)}`);
        l.stage = stageFor(l);
        l.orderStatus = o ? (o.status || 'not-ordered') : (l.inStock ? 'stock' : 'not-ordered');
      }
    },
    orderKey(o) { return `${this.orderRef}||${o.supplierName}||${o.destination}${o.stage ? '||' + o.stage : ''}`; },
    defaultOrderRef() {
      const name = (this.state.customer?.name || '').trim();
      const parts = name.split(/\s+/).filter(Boolean);
      const surname = (parts.length > 1 ? parts[parts.length - 1] : parts[0] || 'JOB')
        .replace(/[^A-Za-z0-9'-]/g, '').toUpperCase() || 'JOB';
      const num = String(this.state.customer?.number || '').replace(/\D/g, '');
      return num ? `${surname}-${num}` : `${surname}-NOQUOTENO`;
    },
    onOrderRefEdit() {
      this.orderRefManual = this.orderRef.trim() !== '' && this.orderRef !== this.defaultOrderRef();
      if (!this.orderRef.trim()) { this.orderRefManual = false; this.orderRef = this.defaultOrderRef(); }
      this.rebuildOrders();
    },
    /* ───────────── SAVING ───────────── */
    /** One Save: creates the project on first save, updates it after that. */
    async saveNow() {
      this.blankDesign = false;
      if (!this.cloudReady) { this.notify('Not connected - check your internet and sign-in'); return; }
      if (!this.currentCloudId && !(this.state.customer && this.state.customer.name)) { this.notify('Type the customer name (Customer & Project) before the first save'); return; }
      // A project always belongs to a contact: link or create one before the first save.
      // Offline on site the contact list may not be loaded, so the save is allowed and
      // the project shows under 'Needs tidying' until it is linked.
      if (!this.currentCloudId && !this.state.customerId && this.online && this.customers.length) {
        this.customerPickerOpen = true; this.cfgOpenState.customer = true;
        this.notify('Link this design to a contact first (Customer record: link existing, or create from details)');
        return;
      }
      if (!this.currentCloudId && this.state.customerId) {
        const existing = this.openProjectsForCustomer(this.state.customerId);
        // The contact's open project has NO drawing yet (e.g. an Insightly project): this
        // drawing simply becomes that project's drawing. No second project, no question.
        // (STG Design, 1 Oct 2026: a drawing started from the contact got pushed into a second project.)
        const empty = existing.find((d) => !d.hasState);
        if (empty) {
          clearTimeout(this._autosaveTimer);
          if (!this.online) { this.currentCloudId = empty.id; this.currentCloudName = empty.name; this.queueOutbox(); this.markSaved(); return; }
          await this.attachDrawingToProject(empty);
          return;
        }
        if (existing.length) {
          const title = this.projectTitle(existing[0]);
          if (!confirm(`"${title}" already has a drawing.\n\nOK = save this drawing as a NEW VERSION of that project (it will be listed as "${title} (2)").\nCancel = don't save yet.`)) return;
          const base = this.suggestedProjectName();
          const taken = new Set(this.cloudDesigns.map((d) => d.name));
          let name = base, n = 2; while (taken.has(name)) name = `${base} (${n++})`;
          clearTimeout(this._autosaveTimer);
          if (!this.online) { this.currentCloudName = name; this.queueOutbox(); this.markSaved(); return; }
          this.cloudSaveName = name;
          await this.saveToCloud();
          this.markSaved();
          return;
        }
      }
      clearTimeout(this._autosaveTimer);
      if (!this.online) { this.queueOutbox(); this.markSaved(); return; }
      await this.saveJob();
      this.markSaved();
    },
    /** First save of a drawing whose contact already has a project with no drawing:
     *  write the drawing INTO that project and carry on editing it there. */
    async attachDrawingToProject(project) {
      this.cloudLoading = true; this.cloudError = null;
      try {
        if (!this.state.customer.number && project.quoteNumber) this.state.customer.number = project.quoteNumber;
        let name = project.name || this.suggestedProjectName();
        const num = String(this.state.customer.number || '').replace(/\D/g, '');
        if (num && !/^\s*\d{3,5}\s*-/.test(name)) name = `${num} - ${name}`;
        const total = this.price && typeof this.price.totalIncVat === 'number' ? this.price.totalIncVat : null;
        await this.withTimeout(updateDesign(project.id, name, this.state, this.userName(), total), 15000);
        await updateProject(project.id, { legacy: false, hasState: true, drawingSource: 'configurator' });
        this.currentCloudId = project.id; this.currentCloudName = name;
        this.markSaved();
        await this.refreshCloudDesigns();
        this.notify(`Saved into the existing project "${name}"`);
      } catch (err) {
        console.error('attach drawing', err);
        if (this.isNetworkError(err)) { this.currentCloudId = project.id; this.currentCloudName = project.name; this.queueOutbox(); this.markSaved(); }
        else this.cloudError = 'Failed to save: ' + err.message;
      } finally { this.cloudLoading = false; }
    },
    async autoSave() {
      if (!this.currentCloudId || !this.cloudReady || this.cloudLoading || !this.dirty) return;
      if (!this.online || this.outbox.some((o) => o.id === this.currentCloudId)) { this.queueOutbox(); this.markSaved(); return; }
      this.autoSaving = true;
      try { await this.withTimeout(updateDesign(this.currentCloudId, this.currentCloudName, this.state, this.userName(), this.price && typeof this.price.totalIncVat === 'number' ? this.price.totalIncVat : null), 10000); this.markSaved(); this.refreshCloudDesigns(); }
      catch (e) { console.warn('autosave', e); if (this.isNetworkError(e)) { this.queueOutbox(); this.markSaved(); } }
      this.autoSaving = false;
    },
    /* ── OFFLINE OUTBOX (Liam 20 Sep 2026: the survey must work in a garden with no signal) ── */
    withTimeout(promise, ms) {
      return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('No connection (timed out)'), { code: 'unavailable' })), ms))]);
    },
    isNetworkError(e) {
      const msg = String((e && e.message) || e || '').toLowerCase();
      return !this.online || (e && (e.code === 'unavailable' || e.code === 'deadline-exceeded')) || /network|offline|timed out|unavailable|failed to fetch/.test(msg);
    },
    loadOutbox() {
      try { this.outbox = JSON.parse(localStorage.getItem('gob-outbox-v1') || '[]'); } catch (e) { this.outbox = []; }
    },
    persistOutbox() {
      try { localStorage.setItem('gob-outbox-v1', JSON.stringify(this.outbox)); } catch (e) { this.notify('Outbox could not be stored on this device (storage full?)'); }
    },
    /** Put the current design in the outbox (replacing an earlier entry for the same design). */
    queueOutbox() {
      if (!this.currentCloudId) { this.currentCloudId = newDesignId(); this.currentCloudName = this.currentCloudName || this.suggestedProjectName(); this.syncUrl(); }
      const entry = { id: this.currentCloudId, name: this.currentCloudName || this.suggestedProjectName(), isNew: !(this.cloudDesigns || []).some((d) => d.id === this.currentCloudId), state: JSON.parse(JSON.stringify(this.state)), author: this.userName(), quoteTotal: this.price && typeof this.price.totalIncVat === 'number' ? this.price.totalIncVat : null, at: Date.now() };
      const i = this.outbox.findIndex((o) => o.id === entry.id);
      if (i >= 0) { entry.isNew = this.outbox[i].isNew; this.outbox.splice(i, 1, entry); } else this.outbox.push(entry);
      this.persistOutbox();
      this.notify(this.online ? 'Saved to the outbox, uploading when the connection allows' : 'No signal: saved on this device, uploads when you are back online');
    },
    outboxTitle() { return this.outbox.map((o) => `${o.name} (${new Date(o.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })})`).join('\n'); },
    /** Upload everything in the outbox, oldest first. Stops at the first failure and tries again later. */
    async flushOutbox(manual = false) {
      if (this.outboxSyncing || !this.outbox.length) return;
      if (!this.online) { if (manual) this.notify('Still no signal'); return; }
      if (!this.cloudReady || !this.user || this.user.email === 'offline') { if (manual) this.notify('Sign in first'); return; }
      this.outboxSyncing = true;
      let done = 0;
      try {
        for (const o of [...this.outbox].sort((a, b) => a.at - b.at)) {
          if (o.isNew) await this.withTimeout(saveDesign(o.name, o.state, o.author, o.id), 20000);
          else await this.withTimeout(updateDesign(o.id, o.name, o.state, o.author, o.quoteTotal), 20000);
          this.outbox = this.outbox.filter((x) => x.id !== o.id); this.persistOutbox(); done++;
        }
        this.notify(`Uploaded ${done} saved design${done === 1 ? '' : 's'} from the outbox`);
        this.refreshCloudDesigns();
      } catch (e) {
        console.warn('outbox', e);
        if (done) this.notify(`Uploaded ${done}, ${this.outbox.length} still waiting (${e.message})`);
        else if (manual) this.notify('Upload failed: ' + e.message);
      }
      this.outboxSyncing = false;
    },
    initOffline() {
      this.loadOutbox();
      window.addEventListener('online', () => { this.online = true; this.flushOutbox(); });
      window.addEventListener('offline', () => { this.online = false; });
      setInterval(() => { if (this.online && this.outbox.length) this.flushOutbox(); }, 60000);
    },
    markSaved() {
      this.dirty = false; this.lastSavedAt = new Date();
      this._justSaved = true; setTimeout(() => { this._justSaved = false; }, 800);
    },
    /** Keep the current design as a separate project (alternative size / revision). */
    /** NEW VERSION = copy first, then edit (Colgan 30 Sep 2026: the autosave had already
     *  written the edits over the original before 'Save as a new version' was pressed).
     *  The copy is made from the design as it is NOW and you are switched onto the copy,
     *  so every later autosave lands on the copy and the original stays untouched. */
    async saveAsNewVersion() {
      if (!this.cloudReady) return;
      const base = this.suggestedProjectName();
      const taken = new Set(this.cloudDesigns.map((d) => d.name));
      let name = base, n = 2; while (taken.has(name)) name = `${base} (${n++})`;
      const origId = this.currentCloudId, origName = this.currentCloudName;
      if (origId && this.dirty) { await this.saveNow(); } // the original keeps everything up to this moment
      clearTimeout(this._autosaveTimer);
      this.currentCloudId = null; this.currentCloudName = '';
      this.cloudSaveName = name;
      await this.saveToCloud();
      this.markSaved();
      this.notify(origId ? `Now editing the new version "${name}". "${origName}" is untouched - your changes from here on save to the new one.` : 'Saved as a new version: ' + name);
    },
    /** Activity tab: put the project's design back to how it was before a listed edit. */
    async restoreProjectHistory(h) {
      const j = this.currentProject;
      if (!j || !h || !h.hasBefore) return;
      if (!confirm(`Put the design back to how it was BEFORE the edit of ${this.fmtDateTime(h.at)}${h.beforeDims ? ` (${h.beforeDims})` : ''}?\n\nThe current version is recorded first, so this can be undone the same way.`)) return;
      this.projectBusy = true;
      try {
        const st = await restoreHistoryEntry(j.id, h.id, this.userName());
        if (this.currentCloudId === j.id) { clearTimeout(this._autosaveTimer); this.state = ensureStateDefaults(st); this.markSaved(); this.$nextTick(() => this.resetUndo && this.resetUndo()); }
        await this.refreshCloudDesigns();
        await this.loadProjectHistory(j.id);
        this.notify('Design restored');
      } catch (e) { this.projectStatus = 'Restore failed: ' + e.message; }
      this.projectBusy = false;
    },
    saveStatusText() {
      if (this.currentCloudId && this.outbox.some((o) => o.id === this.currentCloudId)) return 'Saved on this device (outbox)';
      if (!this.currentCloudId) return this.dirty ? 'Not saved to a project yet' : '';
      if (this.autoSaving) return 'Saving…';
      if (this.dirty) return 'Unsaved changes (auto-saves in a few seconds)';
      if (this.lastSavedAt) { const s = Math.round((Date.now() - this.lastSavedAt) / 1000); return `Saved ${s < 60 ? 'just now' : Math.round(s / 60) + ' min ago'}`; }
      return 'Saved';
    },
    /* ───────────── UNDO / REDO ───────────── */
    pushUndo() {
      const snap = JSON.stringify(this.state);
      if (!this._undo) { this._undo = []; this._redo = []; }
      if (this._undo.length && this._undo[this._undo.length - 1] === snap) return;
      this._undo.push(snap); if (this._undo.length > 60) this._undo.shift();
      this._redo = [];
      this.undoCount = Math.max(0, this._undo.length - 1); this.redoCount = 0;
    },
    resetUndo() { this._undo = [JSON.stringify(this.state)]; this._redo = []; this.undoCount = 0; this.redoCount = 0; },
    applySnapshot(snap) {
      this._applyingHistory = true;
      clearTimeout(this._undoTimer);
      this.state = ensureStateDefaults(JSON.parse(snap));
      this.$nextTick(() => setTimeout(() => { this._applyingHistory = false; }, 400));
    },
    undo() {
      if (!this._undo || this._undo.length < 2) return;
      this._redo.push(this._undo.pop());
      this.applySnapshot(this._undo[this._undo.length - 1]);
      this.undoCount = this._undo.length - 1; this.redoCount = this._redo.length;
    },
    redo() {
      if (!this._redo || !this._redo.length) return;
      const snap = this._redo.pop(); this._undo.push(snap);
      this.applySnapshot(snap);
      this.undoCount = this._undo.length - 1; this.redoCount = this._redo.length;
    },
    /* ───────────── CUSTOM EXTRAS ───────────── */
    addCustomExtra() { if (!this.state.customExtras) this.state.customExtras = []; this.state.customExtras.push({ id: Date.now(), label: '', price: 0, cost: 0, days: 0, supplier: '', materials: '', notes: '' }); },
    removeCustomExtra(i) { this.state.customExtras.splice(i, 1); },
    /* ── Design sidebar sections (site-visit order) ── */
    cfgOpen(k) { return this.cfgOpenState[k] !== false; },
    toggleCfg(k) { this.cfgOpenState = { ...this.cfgOpenState, [k]: !this.cfgOpen(k) }; if (k === 'visit') this.$nextTick(() => this.initSketch()); },
    cfgPreset(p) {
      const all = ['customer', 'site', 'building', 'cladding', 'doors', 'layout', 'electrics', 'extras', 'notes', 'visit'];
      const open = p === 'visit' ? ['customer', 'site', 'building', 'visit'] : p === 'all' ? all : [];
      const st = {}; for (const k of all) st[k] = open.includes(k);
      this.cfgOpenState = st;
      if (open.includes('visit')) this.$nextTick(() => this.initSketch());
      window.scrollTo(0, 0);
    },
    /** Has anything been entered in this section? Drives the tick on the header. */
    cfgDone(k) {
      const s = this.state || {}; const site = s.site || {}; const sv = s.survey || {}; const ex = s.extras || {}; const se = s.structuralExtras || {};
      const any = (o) => Object.values(o || {}).some((v) => v && v !== 'none');
      switch (k) {
        case 'customer': return !!(s.customer && s.customer.name);
        case 'site': return !!(site.location || site.access || site.slope || site.groundType || site.existingStructure || site.powerSource || site.boundaryLeft || site.boundaryRight || site.boundaryRear || site.workingSpace || site.treeWork || site.existingBase || site.accessWidthMm || site.levelsFallMm || site.skipLocation || (s.planning && s.planning.required));
        case 'building': return !!(s.width && s.depth && s.foundationType);
        case 'cladding': return !!(s.cladding && s.cladding.front);
        case 'doors': return (s.components || []).length > 0;
        case 'layout': return !!((s.straightPartition && s.straightPartition.enabled) || (s.partitionRoom && s.partitionRoom.enabled) || (s.bathroom && s.bathroom.enabled) || (s.rooms && s.rooms.length > 1) || (s.partitions && s.partitions.length));
        case 'electrics': return any(ex) || (s.externalFeatures || []).length > 0 || (s.acUnits || []).length > 0;
        case 'extras': return any(se) || (s.customExtras || []).some((c) => c.label) || (s.customDeductions || []).some((c) => c.label) || any(s.deductions) || (s.discount && s.discount.type !== 'none' && s.discount.amount > 0) || (s.featureWalls && any(s.featureWalls));
        case 'notes': return !!(s.customNotes && (s.customNotes.quote || s.customNotes.email || s.customNotes.drawing)) || (s.drawingLabels || []).length > 0;
        case 'visit': return !!(sv.visitDate || sv.referralSource || sv.useCase || sv.budgetRange || sv.competitorQuotes || sv.siteSketch || sv.completed || site.notes);
        default: return false;
      }
    },
    /** Address as three lines for the quote sheet: first line, town, postcode (Liam 20 Sep 2026).
     *  Uses the linked contact's fields when there is one, otherwise splits the typed address. */
    addressLines() {
      const c = this.designCustomer;
      if (c && (c.address || c.town || c.postcode)) return [c.address || '', c.town || '', c.postcode || ''].map((x) => String(x).trim());
      const raw = String((this.state.customer && this.state.customer.address) || '').trim();
      if (!raw) return ['', '', ''];
      let parts = raw.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
      const PC = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
      let postcode = '';
      const last = parts[parts.length - 1] || '';
      const m = last.match(PC);
      if (m) { postcode = (m[1] + ' ' + m[2]).toUpperCase(); const rest = last.replace(PC, '').trim(); parts.pop(); if (rest) parts.push(rest); }
      const town = parts.length > 1 ? parts.pop() : '';
      return [parts.join(', '), town, postcode];
    },
    /** Consent for the AI garden mock-up, recorded with date and who took it (Liam 20 Sep 2026). */
    setMockupConsent(on) {
      if (!this.state.survey) this.state.survey = {};
      this.state.survey.mockupConsent = !!on;
      this.state.survey.mockupConsentAt = on ? new Date().toLocaleDateString('en-GB') : '';
      this.state.survey.mockupConsentBy = on ? this.userName() : '';
    },
    /** Site photos taken from the survey section: filed under the linked contact and tagged with this project. */
    async uploadSurveyPhotos(ev) {
      const files = Array.from((ev.target && ev.target.files) || []);
      const cid = this.state.customerId;
      if (!cid || !files.length) return;
      this.surveyPhotoBusy = true;
      try {
        for (const f of files) {
          const id = await uploadFile(cid, f, this.userName());
          if (this.currentCloudId) await firebase.firestore().collection('customers').doc(cid).collection('files').doc(id).update({ projectName: this.currentCloudName || '', projectId: this.currentCloudId });
        }
        this.surveyPhotoCount += files.length;
        this.notify(`${files.length} photo${files.length === 1 ? '' : 's'} uploaded`);
      } catch (e) { this.notify('Photo upload failed: ' + e.message); }
      this.surveyPhotoBusy = false;
      if (ev.target) ev.target.value = '';
    },
    addCustomDeduction() { if (!this.state.customDeductions) this.state.customDeductions = []; this.state.customDeductions.push({ id: Date.now() + Math.random(), label: '', price: 0 }); },
    removeCustomDeduction(i) { this.state.customDeductions.splice(i, 1); },
    /* ───────────── QUOTE EDIT HISTORY ───────────── */
    async loadProjectHistory(id) {
      this.projectHistory = [];
      try { this.projectHistory = await listHistory(id); } catch (e) { console.warn('history', e); }
    },
    /* ───────────── BLADE HELPERS ───────────── */
    toggleSec(k) { this.secOpen[k] = this.secOpen[k] === false; },
    fmtDateOnly(d) { if (!d) return ''; const x = d instanceof Date ? d : new Date(d); return isNaN(x) ? String(d) : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }); },
    fmtSize(n) { if (!n) return ''; return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; },
    activityRows(notes, tasks) {
      const rows = [];
      for (const n of notes) rows.push({ key: 'n' + n.id, kind: n.kind || 'note', kindLabel: n.kind === 'stage' ? 'Stage' : (n.kind || 'note'), when: n.createdAt || new Date(0), text: n.kind === 'stage' ? (n.title || n.body) : (n.body || n.title), who: n.author, project: n.projectName });
      for (const t of tasks) if (t.done) rows.push({ key: 't' + t.id, kind: 'task', kindLabel: 'Task done', when: t.doneAt ? new Date(t.doneAt) : (t.updatedAt || new Date(0)), text: t.title, who: t.doneBy || t.assignee, project: t.projectName });
      return rows.sort((a, b) => b.when - a.when);
    },
    /* ───────────── TASKS ───────────── */
    async loadTasks() {
      if (!this.cloudReady) return;
      try { this.tasks = await listTasks(); } catch (e) { console.error('tasks', e); }
    },
    async createTask(scope) {
      const t = this.newTask;
      if (!t.title.trim()) return;
      const j = scope === 'project' ? this.currentProject : null;
      const c = scope === 'customer' ? this.currentCustomer : (j && j.customerId ? this.customerById(j.customerId) : null);
      try {
        await addTask({ title: t.title.trim(), due: t.due, assignee: t.assignee || this.userName(), customerId: c ? c.id : '', customerName: c ? c.name : '', projectId: j ? j.id : '', projectName: j ? this.projectTitle(j) : '' }, this.userName());
        this.newTask = { title: '', due: '', assignee: t.assignee };
        await this.loadTasks();
      } catch (e) { this.notify('Task failed: ' + e.message); }
    },
    async toggleTask(t) {
      const done = !t.done;
      try { await updateTask(t.id, { done, doneAt: done ? new Date().toISOString().slice(0, 10) : null, doneBy: done ? this.userName() : '' }); t.done = done; }
      catch (e) { this.notify('Update failed: ' + e.message); }
    },
    async removeTask(t) {
      if (!confirm(`Delete task "${t.title}"?`)) return;
      await deleteTask(t.id);
      this.tasks = this.tasks.filter((x) => x.id !== t.id);
    },
    taskDueClass(t) {
      if (t.done || !t.due) return '';
      const today = new Date().toISOString().slice(0, 10);
      if (t.due < today) return 'overdue';
      if (t.due === today) return 'today';
      return '';
    },
    fmtDue(d) { if (!d) return 'no date'; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); },
    taskListFor(scope) {
      const id = scope === 'project' ? (this.currentProject && this.currentProject.id) : (this.currentCustomer && this.currentCustomer.id);
      if (!id) return [];
      return this.tasks.filter((t) => (scope === 'project' ? t.projectId === id : t.customerId === id) && (this.showDoneTasks || !t.done)).sort((a, b) => (a.done - b.done) || (a.due || '9').localeCompare(b.due || '9'));
    },
    showDesigner() { this.materialsPage = false; this.installerPage = false; this.customersPage = false; this.projectsPage = false; this.homePage = false; this.syncUrl(); window.scrollTo(0, 0); },
    /* ───────────── HOME ───────────── */
    async openHome() {
      this.materialsPage = false; this.installerPage = false; this.customersPage = false; this.projectsPage = false; this.homePage = true;
      if (this.cloudReady && !this.cloudDesigns.length) await this.refreshCloudDesigns();
      if (this.cloudReady && !this.customers.length) await this.loadCustomers();
      this.syncUrl(); window.scrollTo(0, 0);
    },
    closeHome() { this.homePage = false; this.syncUrl(); },
    homeGo() { const r = this.homeResults[0]; if (r) (r.type === 'customer' ? this.openCustomersPage(r.id) : this.openProjectsPage(r.id)); },
    /* ───────────── CRM: PROJECTS ───────────── */
    suggestedProjectName() {
      const c = this.state.customerId ? this.customerById(this.state.customerId) : null;
      return standardProjectName({ quoteNumber: this.state.customer && this.state.customer.number, customerName: this.state.customer && this.state.customer.name, address: this.state.customer && this.state.customer.address, customer: c });
    },
    sourceLabel(j) { return SOURCE_LABELS[j.source] || (j.legacy ? 'Insightly' : 'Old configurator'); },
    sortTable(key) { if (this.tableSort.key === key) this.tableSort.dir = this.tableSort.dir === 'asc' ? 'desc' : 'asc'; else this.tableSort = { key, dir: key === 'updatedAt' || key === 'quoteTotal' ? 'desc' : 'asc' }; },
    fmtMoney(n) { return typeof n === 'number' ? '£' + Math.round(n).toLocaleString() : ''; },
    stageOf(j) { return stageOf(j); },
    stageName(o) { return stageName(o); },
    projectStatusOf(j) { return projectStatusOf(j); },
    projectTitle(j) { return j.name || j.ref || 'Untitled project'; },
    /** Thumbnail + one-line summary of a project's saved drawing, for the contact and project pages. */
    async loadDesignPreview(j) {
      if (!j || !j.hasState || !j.id || this.designPreviews[j.id] || !this.cloudReady) return;
      this.designPreviews = { ...this.designPreviews, [j.id]: { svg: '', summary: 'loading drawing...' } };
      try {
        const st = ensureStateDefaults(await loadDesign(j.id));
        const svg = generateDrawing(st, this.appData.components, this.appData.cladding, null);
        let total = null; try { total = calculatePrice(st).totalIncVat; } catch (e) { /* pricing not ready */ }
        const clad = (this.appData.cladding?.types?.[st.cladding?.front]?.label) || '';
        const doors = (st.components || []).filter((c) => /sliding|bifold|single/.test(c.type)).length;
        const ri = roofInfo(st);
        const summary = [`${(st.width / 1000).toFixed(1)}m x ${(st.depth / 1000).toFixed(1)}m x ${(st.height / 1000).toFixed(2).replace(/0$/, '')}m`, st.tier === 'classic' ? 'Classic' : 'Signature', ri.type !== 'flat' ? ri.label.split(',')[0].toLowerCase() : '', clad ? clad + ' front' : '', doors ? `${doors} door${doors > 1 ? 's' : ''}` : '', total ? formatPrice(total) + ' inc VAT' : ''].filter(Boolean).join(' · ');
        this.designPreviews = { ...this.designPreviews, [j.id]: { svg, summary } };
      } catch (e) { this.designPreviews = { ...this.designPreviews, [j.id]: { svg: '', summary: 'Drawing could not be loaded: ' + e.message } }; }
    },
    designPreview(j) { return (j && this.designPreviews[j.id]) || null; },
    async openProjectsPage(projectId) {
      this.materialsPage = false; this.installerPage = false; this.customersPage = false; this.homePage = false; this.projectsPage = true;
      if (this.cloudReady && !this.cloudDesigns.length) await this.refreshCloudDesigns();
      if (this.cloudReady && !this.customers.length) await this.loadCustomers();
      if (projectId) await this.selectProject(projectId);
      this.syncUrl();
      window.scrollTo(0, 0);
    },
    closeProjectsPage() { this.projectsPage = false; this.syncUrl(); },
    brandOf(j) { return j && j.brand === 'grannexe' ? 'grannexe' : 'gob'; },
    brandLabel(j) { return (BRANDS.find((b) => b.value === this.brandOf(j)) || BRANDS[0]).label; },
    isGrannexe(j) { return this.brandOf(j) === 'grannexe'; },
    async selectProject(id) {
      const j = this.cloudDesigns.find((x) => x.id === id);
      if (!j) { this.projectStatus = 'Project not found'; return; }
      this.projectBrand = this.brandOf(j);
      this.currentProject = j;
      this.projectEdit = false; this.projectDescExpanded = false; this.newNoteOpen = false;
      this.projectDraft = { name: j.name || '', details: j.details || '', quoteNumber: j.quoteNumber || '', projectStatus: projectStatusOf(j), owner: j.owner || '', installStart: j.installStart || '', installEnd: j.installEnd || '', installerName: j.installerName || '', brand: this.brandOf(j) };
      this.projectNotes = []; this.projectFiles = []; this.projectStatus = '';
      this.projectCustomer = j.customerId ? (this.customers.find((c) => c.id === j.customerId) || null) : null;
      this.syncUrl();
      this.loadProjectHistory(id);
      this.loadDesignPreview(j);
      if (j.customerId) {
        try {
          const [notes, files] = await Promise.all([listNotes(j.customerId), listFiles(j.customerId)]);
          if (this.currentProject && this.currentProject.id === id) {
            this.projectNotes = notes.filter((n) => !n.projectId || n.projectId === id);
            this.projectFiles = files.filter((f) => !f.projectName || f.projectName === j.name || (f.parent || '').startsWith('Projects/') && j.insightly && f.parent === 'Projects/' + j.insightly.projectId);
          }
        } catch (e) { console.error('project detail', e); }
      }
    },
    async saveProjectDraft() {
      const j = this.currentProject; const d = this.projectDraft;
      if (!j || !d) return;
      this.projectBusy = true;
      try {
        const fields = { name: d.name, details: d.details, quoteNumber: d.quoteNumber, projectStatus: d.projectStatus, owner: d.owner, installStart: d.installStart, installEnd: d.installEnd, installerName: d.installerName, brand: d.brand === 'grannexe' ? 'grannexe' : 'gob' };
        if (d.projectStatus === 'COMPLETED') fields.jobStatus = 'complete';
        else if (d.projectStatus === 'CANCELLED' || d.projectStatus === 'ABANDONED') fields.jobStatus = 'cancelled';
        else if (['complete', 'cancelled'].includes(j.jobStatus)) fields.jobStatus = (PIPELINE.find((p) => p.order === stageOf(j)) || PIPELINE[0]).status;
        await updateProject(j.id, fields);
        if (j.hasState && j.id === this.currentCloudId) { this.state.customer.number = d.quoteNumber; if (this.state.installer) { this.state.installer.startDate = d.installStart; this.state.installer.endDate = d.installEnd; this.state.installer.name = d.installerName; } }
        await this.refreshCloudDesigns();
        await this.selectProject(j.id);
        this.projectStatus = 'Saved'; this.notify('Project saved');
      } catch (e) { this.projectStatus = 'Save failed: ' + e.message; }
      this.projectBusy = false;
    },
    async setProjectStage(order) {
      const j = this.currentProject;
      if (!j || order === stageOf(j)) return;
      const st = PIPELINE.find((p) => p.order === order);
      this.projectBusy = true;
      try {
        await updateProject(j.id, { stage: order, stageName: st.name, jobStatus: st.status, projectStatus: order >= 17 ? 'COMPLETED' : 'IN PROGRESS' });
        if (j.customerId) await addNote(j.customerId, { body: `Project Pipeline stage changed to '${st.name}'`, title: `Project Pipeline stage changed to '${st.name}'`, kind: 'stage', projectId: j.id, projectName: j.name }, this.userName());
        if (j.id === this.currentCloudId) this.state.jobStatus = st.status;
        await this.refreshCloudDesigns();
        await this.selectProject(j.id);
      } catch (e) { this.projectStatus = 'Stage change failed: ' + e.message; }
      this.projectBusy = false;
    },
    async addProjectNote() {
      const j = this.currentProject; const body = (this.projectNote || '').trim();
      if (!j || !body) return;
      if (!j.customerId) { this.projectStatus = 'Link this project to a customer first (notes live on the customer)'; return; }
      this.projectBusy = true;
      try {
        await addNote(j.customerId, { body, kind: this.projectNoteKind, projectId: j.id, projectName: j.name }, this.userName());
        this.projectNote = '';
        const notes = await listNotes(j.customerId);
        this.projectNotes = notes.filter((n) => !n.projectId || n.projectId === j.id);
      } catch (e) { this.projectStatus = 'Note failed: ' + e.message; }
      this.projectBusy = false;
    },
    async removeProjectNote(n) {
      const j = this.currentProject;
      if (!j || !j.customerId || !confirm('Delete this note?')) return;
      await deleteNote(j.customerId, n.id);
      this.projectNotes = this.projectNotes.filter((x) => x.id !== n.id);
    },
    async uploadProjectFile(ev) {
      const j = this.currentProject;
      const files = Array.from((ev.target && ev.target.files) || []);
      if (!j || !files.length) return;
      if (!j.customerId) { this.projectStatus = 'Link this project to a customer first (documents live on the customer)'; return; }
      this.projectBusy = true;
      try {
        for (const f of files) { const id = await uploadFile(j.customerId, f, this.userName()); await firebase.firestore().collection('customers').doc(j.customerId).collection('files').doc(id).update({ projectName: j.name, projectId: j.id }); }
        await this.selectProject(j.id);
        this.notify(`${files.length} file${files.length === 1 ? '' : 's'} uploaded`);
      } catch (e) { this.projectStatus = 'Upload failed: ' + e.message; }
      this.projectBusy = false;
      if (ev.target) ev.target.value = '';
    },
    async linkProjectCustomer(c) {
      const j = this.currentProject;
      if (!j || !c) return;
      await updateProject(j.id, { customerId: c.id, customer: j.customer || c.name });
      this.newProjectQuery = '';
      await this.refreshCloudDesigns();
      await this.selectProject(j.id);
    },
    async createProjectFromForm() {
      const f = this.newProject;
      if (!f.name.trim()) { this.projectStatus = 'Give the project a name (e.g. 4500 - Smith - Bromley)'; return; }
      const c = this.customers.find((x) => x.id === f.customerId);
      // A project always belongs to a contact (Liam 30 Sep 2026: two 'Colgan' projects with no contact).
      if (!c) { this.projectStatus = 'Pick the contact first. If they are not in Contacts yet, use "Create the contact first" below.'; return; }
      // ONE project per contact (Liam 30 Sep 2026): a contact with an open project gets a
      // second one only on a deliberate yes (e.g. a genuine second building).
      const existing = this.openProjectsForCustomer(c.id);
      if (existing.length && !confirm(`${c.name} already has an open project: "${this.projectTitle(existing[0])}".\n\nNormally there is ONE project per contact - open that one and add a new design version inside it.\n\nCreate a SECOND project anyway?`)) { this.projectStatus = ''; this.newProjectOpen = false; await this.selectProject(existing[0].id); return; }
      this.projectBusy = true;
      try {
        const id = await createProject({ name: f.name.trim(), quoteNumber: f.quoteNumber.trim() || (f.name.match(/^\s*(\d{3,5})/) || [])[1] || '', customerId: c ? c.id : '', customerName: c ? c.name : '', address: c ? [c.address, c.postcode].filter(Boolean).join(', ') : '', details: f.details, brand: f.brand }, this.userName());
        this.projectBrand = f.brand === 'grannexe' ? 'grannexe' : 'gob';
        this.newProject = { name: '', quoteNumber: '', customerId: '', details: '', brand: this.projectBrand }; this.newProjectOpen = false;
        await this.refreshCloudDesigns();
        await this.selectProject(id);
        this.notify('Project created');
      } catch (e) { this.projectStatus = 'Create failed: ' + e.message; }
      this.projectBusy = false;
    },
    async removeProject() {
      const j = this.currentProject;
      if (!j) return;
      const title = this.projectTitle(j);
      if (j.hasState) {
        const typed = prompt(`"${title}" has a drawing, quote and materials attached.\n\nDeleting removes all of that for good. Notes and files stay on the contact.\n\nType DELETE to confirm:`);
        if (typed === null) return;
        if (typed.trim().toUpperCase() !== 'DELETE') { this.projectStatus = 'Not deleted (you did not type DELETE)'; return; }
      } else if (!confirm(`Delete project "${title}"? Notes and files stay on the contact. This cannot be undone.`)) return;
      this.projectBusy = true;
      try {
        await deleteProject(j.id);
        if (this.currentCloudId === j.id) { this.currentCloudId = null; this.currentCloudName = ''; }
        this.tasks = (this.tasks || []).filter((t) => t.projectId !== j.id);
        this.currentProject = null; this.projectDraft = null;
        await this.refreshCloudDesigns();
        this.syncUrl();
        this.notify('Deleted: ' + title);
      } catch (e) { this.projectStatus = 'Delete failed: ' + e.message; }
      this.projectBusy = false;
    },
    async removeProjectFile(f) {
      const j = this.currentProject;
      const cid = j && j.customerId;
      if (!cid || !confirm(`Remove "${f.name}"? This deletes the file for good.`)) return;
      try {
        if (f.storagePath && firebase.storage) await firebase.storage().ref(f.storagePath).delete().catch(() => {});
        await deleteFileRecord(cid, f.id);
        this.projectFiles = this.projectFiles.filter((x) => x.id !== f.id);
        this.customerFiles = this.customerFiles.filter((x) => x.id !== f.id);
        this.notify('Removed: ' + f.name);
      } catch (e) { this.projectStatus = 'Remove failed: ' + e.message; }
    },
    async attachDesignToProject(design) {
      const j = this.currentProject;
      if (!j || !design) return;
      if (!confirm(`Attach the drawing "${design.name}" to project "${j.name}"?\n\nThe project takes over the drawing, quote and materials; the separate design entry is removed.`)) return;
      this.projectBusy = true;
      try {
        await mergeDesignIntoProject(j.id, design.id);
        if (this.currentCloudId === design.id) { this.currentCloudId = j.id; this.currentCloudName = j.name; }
        await this.refreshCloudDesigns();
        await this.selectProject(j.id);
        this.notify('Drawing attached to ' + j.name);
      } catch (e) { this.projectStatus = 'Attach failed: ' + e.message; }
      this.projectBusy = false;
    },
    async openProjectDesign(view = 'design') {
      const j = this.currentProject;
      if (!j) return;
      if (j.customerId) this.currentCustomer = this.customers.find((c) => c.id === j.customerId) || this.currentCustomer;
      this.projectsPage = false;
      await this.openCustomerProject(j, view);
    },
    /** URL = ?job=<cloud id>&view=design|materials|installer|customers|projects - reload / back / share safe. */
    syncUrl() {
      const p = new URLSearchParams();
      if (this.currentCloudId) p.set('job', this.currentCloudId);
      const view = this.homePage ? 'home' : this.projectsPage ? 'projects' : this.customersPage ? 'customers' : this.installerPage ? 'installer' : this.materialsPage ? 'materials' : 'design';
      if (view !== 'design') p.set('view', view);
      if (view === 'customers') { p.delete('job'); if (this.currentCustomer && this.currentCustomer.id) p.set('customer', this.currentCustomer.id); }
      if (view === 'projects') { p.delete('job'); if (this.currentProject && this.currentProject.id) p.set('project', this.currentProject.id); }
      if (view === 'home') p.delete('job');
      const q = p.toString();
      const url = `${window.location.pathname}${q ? '?' + q : ''}`;
      if (window.location.search !== (q ? '?' + q : '')) window.history.pushState({ job: this.currentCloudId, view }, '', url);
    },
    applyView(view, customerId, projectId) {
      if (view === 'home') this.openHome();
      else if (view === 'projects') this.openProjectsPage(projectId || null);
      else if (view === 'customers') this.openCustomersPage(customerId || null);
      else if (view === 'materials') { this.customersPage = false; this.openMaterialsPage(); }
      else if (view === 'installer') { this.customersPage = false; this.openInstallerPage(); }
      else { this.materialsPage = false; this.installerPage = false; this.customersPage = false; this.projectsPage = false; this.homePage = false; }
    },
    async restoreFromUrlOrDraft() {
      const p = new URLSearchParams(window.location.search);
      const jobId = p.get('job');
      const view = p.get('view') || (p.get('materials') === '1' ? 'materials' : p.get('installer') === '1' ? 'installer' : (jobId || !this.cloudReady) ? 'design' : 'home');
      this._restoring = true;
      try {
        if (jobId && this.cloudReady) {
          await this.loadFromCloud({ id: jobId, name: '' });
          if (!this.currentCloudName) this.currentCloudName = this.cloudDesigns.find((d) => d.id === jobId)?.name || '';
        } else {
          // no job in the URL: bring back whatever was on screen last time
          const raw = localStorage.getItem('gob-draft-v1');
          if (raw) {
            const draft = JSON.parse(raw);
            if (draft && draft.state && draft.state.width) {
              this.state = ensureStateDefaults(draft.state);
              this.currentCloudId = draft.cloudId || null;
              this.currentCloudName = draft.cloudName || '';
              this.nextCompId = 100 + (this.state.components?.length || 0);
              this.nextFeatureId = 1000 + (this.state.externalFeatures?.length || 0);
              this.nextAcUnitId = 2000 + (this.state.acUnits?.length || 0);
              this.nextLabelId = 3000 + (this.state.drawingLabels?.length || 0);
            }
          }
        }
      } catch (e) { console.warn('restore failed', e); }
      finally { this._restoring = false; }
      if (p.get('print') === 'agreement') this.printMode = 'agreement';
      this.applyView(view, p.get('customer'), p.get('project'));
      window.addEventListener('popstate', (ev) => {
        const q = new URLSearchParams(window.location.search);
        const v = q.get('view') || 'design';
        const j = q.get('job');
        if (j && j !== this.currentCloudId) this.loadFromCloud({ id: j, name: '' }).then(() => this.applyView(v, q.get('customer'), q.get('project')));
        else this.applyView(v, q.get('customer'), q.get('project'));
      });
    },
    newJob() {
      this.state = ensureStateDefaults(JSON.parse(JSON.stringify(this.appData.defaults || {})));
      this.currentCloudId = null; this.currentCloudName = ''; this.orderRef = ''; this.orderRefManual = false;
      this.blankDesign = false;
      this.bomLines = []; this.orders = [];
      this.dirty = false; this.lastSavedAt = null;
      this.$nextTick(() => this.resetUndo());
      try { localStorage.removeItem('gob-draft-v1'); } catch (e) { /* ignore */ }
      this.materialsPage = false; this.installerPage = false; this.customersPage = false; this.projectsPage = false; this.homePage = false;
      this.syncUrl();
    },
    async openJob(job) {
      await this.loadFromCloud(job);
      this.ensureLabourState();
      this.orderRefManual = false;
      await this.generateBom();
      this.materialsPage = true; this.installerPage = false; this.customersPage = false; this.projectsPage = false; this.homePage = false;
      window.scrollTo(0, 0);
    },
    async saveJob() {
      if (!this.cloudReady) { this.bomStatus = 'Cloud not ready - use Save in the header'; return; }
      if (this.currentCloudId) { await this.updateCloudSave(); }
      else { this.cloudSaveName = this.suggestedProjectName(); await this.saveToCloud(); }
      this.bomStatus = `Job saved (${this.currentCloudName})`;
    },
    setJobStatus(v) { this.state.jobStatus = v; if (this.currentCloudId) this.updateCloudSave(); },
    statusMeta(v) { return this.jobStatuses.find((x) => x.value === v) || { label: v }; },
    fmtShortDate(d) { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); },
    setStock(m, field, value) {
      if (!m.stock) m.stock = { have: null, min: null };
      m.stock[field] = value === '' ? null : Number(value);
    },
    issueKitToJob() {
      // Decrement factory stock by the boxes this job takes, once.
      if (this.state.kitIssuedAt) { this.bomStatus = `Kit already issued to this job on ${new Date(this.state.kitIssuedAt).toLocaleDateString('en-GB')}`; return; }
      let n = 0;
      for (const row of this.stockLedger) {
        if (row.needBoxes > 0 && row.m.stock && row.m.stock.have !== null && row.m.stock.have !== undefined) { row.m.stock.have = Math.max(0, Number(row.m.stock.have) - row.needBoxes); n += 1; }
      }
      this.state.kitIssuedAt = new Date().toISOString();
      this.saveCat();
      this.bomStatus = `Kit issued: stock reduced on ${n} items, catalogue saved`;
    },
    async copyReplenishment() {
      const low = this.stockLedger.filter((r) => r.low || r.short);
      const lines = low.map((r) => `- ${r.name}: have ${r.have || 0}, min ${r.min || 0}${r.needBoxes ? `, this job needs ${r.needBoxes}` : ''} -> order ${Math.max(1, Math.ceil((Number(r.min || 0) * 2) - Number(r.have || 0) + r.needBoxes))} x ${r.unit}${r.m.notes && /LINK: (\S+)/.test(r.m.notes) ? `  ${r.m.notes.match(/LINK: (\S+)/)[1]}` : ''}`);
      const txt = `Stock replenishment - ${new Date().toLocaleDateString('en-GB')}\n\n${lines.join('\n')}`;
      await navigator.clipboard.writeText(txt);
      this.bomStatus = `Replenishment list copied (${low.length} items)`;
    },
    async openMaterialsPage() {
      this.ensureLabourState();
      this.installerPage = false;
      this.materialsPage = true;
      if (this.cloudReady && !this.cloudDesigns.length) this.refreshCloudDesigns();
      this.catalogueOpen = false; this.suppliersOpen = false;
      await this.ensureCatalogue();
      await this.generateBom(); // always rebuilt for the design that is loaded NOW (stale-list bug, Ed Currer 19 Sep)
      window.scrollTo(0, 0);
    },
    toggleCollapse(key) { this.collapsed[key] = !this.collapsed[key]; },
    ensureLabourState() {
      if (!this.state) return;
      if (!this.state.labour) this.state.labour = { dayRate: DEFAULT_DAY_RATE, extraDays: 0, extraDaysLabel: '', otherSubcontract: 0, otherSubcontractLabel: '' };
      if (!this.state.installer) this.state.installer = { name: '', email: '', phone: '', agreedPrice: '', daysOverride: '', startDate: '', endDate: '', notes: '' };
    },
    // Installer register lives INSIDE the catalogue document (settings/catalogue),
    // the one Firestore doc the rules already allow - a separate doc was refused.
    async ensureInstallers() {
      await this.ensureCatalogue();
      if (!Array.isArray(this.catalogue.installers)) this.catalogue.installers = [];
      this.installers = this.catalogue.installers;
    },
    async openInstallerPage() {
      this.ensureLabourState();
      await this.ensureCatalogue();
      await this.ensureInstallers();
      await this.generateBom();
      this.materialsPage = false;
      this.installerPage = true;
      window.scrollTo(0, 0);
    },
    pickInstaller(name) {
      this.ensureLabourState();
      const i = this.installers.find((x) => x.name === name);
      this.state.installer.name = name;
      if (i) {
        this.state.installer.email = i.email || '';
        this.state.installer.phone = i.phone || '';
        if (i.dayRate > 0) this.state.labour.dayRate = i.dayRate;
      }
    },
    addInstallerRow() { this.installers.unshift(emptyInstaller()); },
    removeInstallerRow(i) { this.installers = this.installers.filter((x) => x !== i); },
    async saveInstallerList() {
      this.installersSaveStatus = 'Saving…';
      try {
        this.catalogue.installers = this.installers.filter((i) => i.name && i.name.trim());
        this.installers = this.catalogue.installers;
        const where = await saveCatalogue(this.catalogue);
        this.installersSaveStatus = where === 'cloud' ? 'Saved (cloud)' : 'Saved locally';
      }
      catch (e) { this.installersSaveStatus = 'Save failed: ' + e.message; }
      setTimeout(() => { this.installersSaveStatus = ''; }, 3000);
    },
    /** Browser "Save as PDF" names the file after the page title, so set it for the print
     *  and put it back afterwards: "PATEL-4595 - Satch Patel - Logistics pack" (Liam 22 Sep 2026). */
    printFileName(kind) {
      const ref = (this.orderRef || this.defaultOrderRef() || '').trim();
      const name = ((this.state && this.state.customer && this.state.customer.name) || '').trim();
      return [ref, name, kind].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, ' ');
    },
    printWithTitle(kind) {
      const prev = document.title;
      document.title = this.printFileName(kind);
      const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
      window.addEventListener('afterprint', restore);
      setTimeout(restore, 60000); // Safari on iPad does not always fire afterprint
      this.$nextTick(() => window.print());
    },
    printInstallerPack() { this.printWithTitle(this.printMode === 'agreement' ? 'Installer agreement' : 'Installer job pack'); },
    fmtDateLong(iso) {
      if (!iso) return '________________';
      return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    },
    openingsOn(elev) {
      const defs = { ...(this.appData.components?.doors || {}), ...(this.appData.components?.windows || {}) };
      return (this.state.components || []).filter((c) => c.elevation === elev).map((c) => ({ ...c, def: defs[c.type] || {} }));
    },
    collapseAll(flag) {
      const keys = this.bomView === 'supplier' ? this.supplierSections.map((x) => x.name) : this.categorySections.map((x) => 'cat:' + x.name);
      for (const k of keys) this.collapsed[k] = flag;
    },
    orderNoteFor(supplierName) { return (this.state.orderNotes || {})[supplierName] || { delivery: '', notes: '' }; },
    setOrderNote(supplierName, field, value) {
      if (!this.state.orderNotes) this.state.orderNotes = {};
      this.state.orderNotes[supplierName] = { ...this.orderNoteFor(supplierName), [field]: value };
      this.rebuildOrders();
    },
    printMaterials() { this.printWithTitle('Logistics pack'); },
    /** Van-loading order within a supplier: doors first, then windows, then the rest (Liam 22 Sep 2026). */
    loadOrder(l) { const n = (l.catalogueName || l.name || '').toLowerCase(); const isGlass = /glass|glazed unit/.test(n); if (!isGlass && /bi-?fold|sliding|door/.test(n) && !/seal|trim|mat|ironmongery|lining/.test(n)) return 0; if (!isGlass && /window/.test(n)) return 1; if (isGlass && /door|bi-?fold|sliding/.test(n)) return 2; if (isGlass) return 3; return 4; },
    useTagDefault(name) { return USE_TAGS[name] || ''; },
    useTag(l) {
      // A "use" typed on the catalogue line wins over the built-in wording (editable by Liam, 22 Sep 2026)
      const mat = l.material || (this.catalogue && this.catalogue.materials || []).find((x) => x.name === (l.catalogueName || l.name));
      if (l.use) return l.use; // wording set on the line itself (decking, alternatives)
      let base = (mat && mat.use) || USE_TAGS[l.catalogueName || l.name] || '';
      // cladding: the walls it goes on change per job, so they are added here, never typed in the catalogue
      if (l.useNote) { base = base.replace(/\s*\(.*$/, '').trim() || 'EXTERNAL CLADDING'; return `${base} (${l.useNote})`; }
      if (base) return base;
      const m = /^On the (front|rear|left side|right side)/i.exec(l.derivation || '');
      if (m) return `${m[1].toUpperCase()} WALL OPENING - FRAME ONLY, UNGLAZED`;
      return l.material?.category || '';
    },
    /** "2 each" -> "2"; "2 roll" -> "2 rolls"; "1 box of 50" stays. */
    fmtQty(qty, unit) {
      const u = (unit || '').trim();
      if (!u) return `${qty}`;
      if (/^(each|no\.|nr|unit)$/i.test(u)) return `${qty} each`; // Liam prefers "1 each
      if (/^(m²|m2|linear m|m|kg|l)$/i.test(u)) return `${qty} ${u}`;
      if (/\bof\b|\d/.test(u)) return `${qty} × ${u}`;
      const plural = Number(qty) === 1 ? u : (u.endsWith('x') || u.endsWith('s') || u.endsWith('ch') ? u + 'es' : u + 's');
      return `${qty} ${plural}`;
    },
    orderAs(l) {
      if (l.stockPlan && l.stockPlan.text) return l.stockPlan.text;
      if (l.orderText) return l.orderText;
      if (l.orderUnit && l.orderUnit !== l.unit) return `${l.orderQty} × ${l.orderUnit}`;
      return this.fmtQty(l.orderQty, l.unit);
    },
    async sendOrder(order) {
      if (!order.supplier?.email) { this.bomStatus = `${order.supplierName}: no order email set (Suppliers editor)`; return false; }
      try {
        this.sending = true;
        const id = await sendEmail({ to: order.supplier.email, subject: order.email.subject, body: order.email.body });
        if (!this.state.ordersSent) this.state.ordersSent = {};
        this.state.ordersSent[this.orderKey(order)] = { at: new Date().toISOString(), to: order.supplier.email, gmailId: id, lines: order.items.length };
        order.sentAt = this.state.ordersSent[this.orderKey(order)].at;
        if (!this.state.orderStatus) this.state.orderStatus = {};
        if (!this.state.orderStatus[this.orderKey(order)]) this.state.orderStatus[this.orderKey(order)] = { status: 'ordered', at: order.sentAt };
        this.sendLog.unshift(`Sent to ${order.supplierName} (${order.supplier.email}) from ${gmailSignedInAs() || this.senderEmail}`);
        return true;
      } catch (e) {
        this.sendLog.unshift(`FAILED ${order.supplierName}: ${e.message}`);
        return false;
      } finally { this.sending = false; }
    },
    /** One button: review, then send every unsent order with an email address. */
    async sendAllOrders() {
      const todo = this.orders.filter((o) => o.supplier?.email && !o.sentAt);
      let ok = 0;
      for (const o of todo) { if (await this.sendOrder(o)) ok += 1; }
      this.sendReview = false;
      const noEmail = this.orders.filter((o) => !o.supplier?.email).length;
      this.bomStatus = `${ok} of ${todo.length} purchase orders sent${noEmail ? ` - ${noEmail} supplier${noEmail === 1 ? '' : 's'} still have no email set` : ''}`;
    },
    // Per-JOB overrides (saved with the quote state, NOT the catalogue):
    // everything is site delivery as standard; Liam allocates leftover factory
    // stock to particular jobs here.
    setLineSupply(line, supply) {
      line.supply = supply;
      line.destination = supply === 'factory' ? 'factory' : 'site';
      line.inStock = supply === 'stock';
      if (!this.state.bomOverrides) this.state.bomOverrides = {};
      this.state.bomOverrides[line.name] = { supply };
      this.rebuildOrders();
    },
    // legacy names kept for any old template references
    setLineDestination(line, dest) { this.setLineSupply(line, dest); },
    toggleLineStock(line) { this.setLineSupply(line, line.inStock ? 'site' : 'stock'); },
    setOrderStatus(order, status) {
      if (!this.state.orderStatus) this.state.orderStatus = {};
      if (!status) delete this.state.orderStatus[this.orderKey(order)];
      else this.state.orderStatus[this.orderKey(order)] = { status, at: new Date().toISOString() };
      this.rebuildOrders();
    },
    statusLabel(o) {
      const d = o.statusAt ? new Date(o.statusAt).toLocaleDateString('en-GB') : '';
      return o.status === 'delivered' ? `Delivered ${d}` : o.status === 'ordered' ? `Ordered ${d}` : 'NOT ORDERED';
    },
    async saveCat() {
      this.catSaveStatus = 'Saving…';
      try {
        const where = await saveCatalogue(this.catalogue);
        this.catSaveStatus = where === 'cloud' ? 'Saved to cloud ✓' : 'Saved on this device ✓ (cloud offline)';
      } catch (e) {
        this.catSaveStatus = 'Save failed: ' + (e.message || e);
      }
      setTimeout(() => { this.catSaveStatus = ''; }, 4000);
    },
    addCatalogueRow() {
      this.catalogue.materials.unshift(catalogueEmptyMaterial());
    },
    removeCatalogueRow(mat) {
      if (!confirm(`Delete "${mat.name}" from the catalogue?`)) return;
      this.catalogue.materials = this.catalogue.materials.filter((m) => m !== mat);
    },
    addSupplierRow() {
      this.catalogue.suppliers.unshift({ name: '', email: '', phone: '', notes: '' });
    },
    async copyOrderEmail(order) {
      const txt = `To: ${order.supplier?.email || '[no email set - add it under Suppliers]'}\nSubject: ${order.email.subject}\n\n${order.email.body}`;
      await navigator.clipboard.writeText(txt);
      order.copied = true;
      setTimeout(() => { order.copied = false; }, 2500);
    },
    async copyAllOrders() {
      const txt = this.orders.map((o) => `To: ${o.supplier?.email || '[no email]'}\nSubject: ${o.email.subject}\n\n${o.email.body}`).join('\n\n========================================\n\n');
      await navigator.clipboard.writeText(txt);
      this.bomStatus = 'All purchase orders copied to clipboard';
    },
    /** Gmail compose URL - opens Gmail in the GOB account (authuser) with To / Subject / Body filled in. */
    gmailOrderUrl(order) {
      const p = new URLSearchParams({ authuser: this.senderEmail, view: 'cm', fs: '1', to: order.supplier?.email || '', su: order.email.subject, body: order.email.body });
      return `https://mail.google.com/mail/u/0/?${p.toString()}`;
    },
    /** Gmail-safe HTML for a purchase order (inline styles only). */
    orderEmailHtml(order) {
      const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const lines = order.email.body.split('\n');
      const out = [];
      let list = null;
      const flush = () => { if (list) { out.push(`<ul style="margin:0 0 14px 0;padding-left:22px;">${list.join('')}</ul>`); list = null; } };
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith('- ')) {
          if (!list) list = [];
          // sub-lines (4-space indented) belong to this item
          const subs = [];
          while (i + 1 < lines.length && /^\s{4}\S/.test(lines[i + 1])) { subs.push(lines[++i].trim()); }
          list.push(`<li style="margin:0 0 6px 0;">${esc(line.slice(2))}${subs.length ? `<div style="color:#666;font-size:12px;margin-top:2px;">${subs.map(esc).join('<br>')}</div>` : ''}</li>`);
          continue;
        }
        flush();
        if (line.trim() === '') continue;
        if (/^Delivery address$/i.test(line.trim())) { out.push(`<p style="margin:0 0 4px 0;"><strong>${esc(line)}</strong></p>`); continue; }
        // address block: consecutive non-empty lines after "Delivery address" stay together
        out.push(`<p style="margin:0 0 ${lines[i + 1] && lines[i + 1].trim() !== '' && !lines[i + 1].startsWith('- ') ? '0' : '14px'} 0;">${esc(line)}</p>`);
      }
      flush();
      return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222;">${out.join('')}</div>`;
    },
    /** Copy for Gmail: rich HTML + plain text on the clipboard. */
    async copyOrderForGmail(order) {
      const plain = order.email.body;
      const html = this.orderEmailHtml(order);
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        order.copied = true; setTimeout(() => { order.copied = false; }, 2500);
        this.bomStatus = `Copied for Gmail - paste into the body. Subject: ${order.email.subject}`;
      } catch (e) { await this.copyOrderEmail(order); }
    },
    mailtoOrder(order) {
      const to = order.supplier?.email || '';
      return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(order.email.subject)}&body=${encodeURIComponent(order.email.body)}`;
    },

    step(obj, key, delta, min = 0, max = 10) {
      obj[key] = Math.max(min, Math.min(max, (obj[key] || 0) + delta));
    },

    getCompWidth(comp) {
      const allComps = { ...this.appData.components?.doors, ...this.appData.components?.windows };
      const def = allComps[comp.type];
      return def?.width || 900;
    },

    canMoveVertically(comp) {
      // Only non-fullHeight windows can be moved vertically
      const allComps = { ...this.appData.components?.doors, ...this.appData.components?.windows };
      const def = allComps[comp.type];
      // Doors are always ground level, fullHeight windows are fixed
      if (!def) return false;
      return def.category === 'standard' || def.category === 'slot';
    },

    addComponent(type) {
      const allComps = { ...this.appData.components.doors, ...this.appData.components.windows };
      const def = allComps[type];
      if (!def) return;
      const pos = Math.round((this.state.width / 2 - def.width / 2) / 50) * 50;
      const comp = {
        id: 'comp-' + (this.nextCompId++),
        type,
        elevation: 'front',
        positionX: Math.max(0, pos),
        label: def.label,
      };
      // Add handleSide for sliding and single doors
      if (type.includes('sliding') || type.includes('single')) {
        comp.handleSide = 'right';
      }
      this.state.components.push(comp);
    },

    removeComponent(id) {
      this.state.components = this.state.components.filter(c => c.id !== id);
    },
    /* ───────────── INTERNAL WALLS (any number) + ROOM LABELS ───────────── */
    isLargeBuilding() { return this.state ? isLargeBuilding(this.state) : false; },
    partitionSummary() { return this.state ? partitionSummary(this.state) : { count: 0, metres: 0, doors: 0 }; },
    roomSchedule() { return this.state ? roomSchedule(this.state) : { rooms: 0, byKind: {}, items: [], total: 0, plumbed: 0 }; },
    roomKinds() { return ROOM_KINDS; },
    roofInfo() { return this.state ? roofInfo(this.state) : { type: 'flat', rise: 0 }; },
    roomScheduleText() {
      const rs = this.roomSchedule(); if (!rs.rooms) return '';
      const names = { office: 'office', meeting: 'meeting room', reception: 'reception', kitchenette: 'kitchenette', wc: 'WC', shower: 'shower room', store: 'store', corridor: 'corridor', other: 'room' };
      return Object.keys(rs.byKind).map((k) => { const n = rs.byKind[k].length; const nm = names[k] || k; return `${n} ${nm}${n > 1 ? (nm.endsWith('s') ? '' : 's') : ''}`; }).join(', ');
    },
    addPartition(dir) {
      if (!Array.isArray(this.state.partitions)) this.state.partitions = [];
      const w = this.state.width, d = this.state.depth, n = this.state.partitions.length + 1;
      const p = dir === 'h'
        ? { id: 'pw-' + Date.now(), dir: 'h', x: 150, y: Math.round(d / 2 / 50) * 50, len: w - 300, label: '', doors: [{ pos: 0.5, swing: 'a', flipped: false }], loadBearing: false }
        : { id: 'pw-' + Date.now(), dir: 'v', x: Math.round(w / 2 / 50) * 50, y: 150, len: d - 300, label: '', doors: [{ pos: 0.5, swing: 'a', flipped: false }], loadBearing: false };
      this.state.partitions.push(p);
    },
    removePartition(i) { this.state.partitions.splice(i, 1); this.planSelection = null; },
    setPlanTool(t) { if (this.siteDraft) finishDraft(); this.planTool = this.planTool === t ? 'select' : t; if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); },
    setPlanSheet(s) { this.planSheet = s; this.planSelection = null; this.planTool = 'select'; if (this.siteDraft) finishDraft(); this.zoomReset(); },
    // ── zoom / pan (CSS transform on the canvas wrapper; the editor reads positions through getScreenCTM so it follows) ──
    zoomAt(px, py, f) {
      const z = this.planZoom; const k = Math.max(0.25, Math.min(8, z.k * f)); const r = k / z.k;
      this.planZoom = { k, x: px - (px - z.x) * r, y: py - (py - z.y) * r };
    },
    zoomBy(f) { const c = document.getElementById('drawing-canvas'); const w = c ? c.clientWidth : 800, h = c ? c.clientHeight : 600; this.zoomAt(w / 2, h / 2, f); },
    zoomReset() { this.planZoom = { k: 1, x: 0, y: 0 }; },
    // ── site objects ──
    addSiteObject(kind) {
      if (!Array.isArray(this.state.siteObjects)) this.state.siteObjects = [];
      const id = 'so-' + Date.now().toString(36); const W = this.state.width, D = this.state.depth;
      const F = { desk: { w: 1600, h: 800 }, chair: { w: 500, h: 500 }, sofa: { w: 1600, h: 800 }, table: { w: 2400, h: 1100, seats: 8 }, kitchen: { w: 2400, h: 600 }, wc: { w: 450, h: 750 }, basin: { w: 550, h: 450 }, 'reception-desk': { w: 2000, h: 800 } }[kind];
      if (F) { const o = { id, kind, x: Math.round(W / 2 / 50) * 50 - F.w / 2, y: Math.round(D / 2 / 50) * 50 - F.h / 2, rot: 0, label: '', ...F }; this.state.siteObjects.push(o); this.planSelection = { type: 'site', id }; return; }
      const base = { building: { kind, x: W + 3000, y: 0, w: 5000, h: 4000, rot: 0, label: 'Existing building' }, parking: { kind, x: -3500, y: 0, w: 2400, h: 4800, rot: 0, label: '' },
        tree: { kind, x: W + 2000, y: D + 2500, r: 1500, label: '' }, area: { kind, x: 0, y: D + 500, w: W, h: 2000, rot: 0, label: 'Proposed decking area' }, overlay: { kind, x: 0, y: 0, w: Math.min(W, 5000), h: Math.min(D, 8000), rot: 0, label: 'Existing building (to be removed)' }, text: { kind, x: W / 2, y: D + 2500, label: 'Text' }, north: { kind, x: -2000, y: -2000, rot: 0 },
        path: { kind, pts: [{ x: W / 2, y: D + 500 }, { x: W / 2, y: D + 4500 }], width: 1200, label: '' }, fence: { kind, pts: [{ x: -1500, y: -1500 }, { x: W + 1500, y: -1500 }], width: 0, label: '' } }[kind];
      if (!base) return;
      const o = { id, ...base }; this.state.siteObjects.push(o); this.planSelection = { type: 'site', id };
    },
    removeSiteObject(i) { this.state.siteObjects.splice(i, 1); this.planSelection = null; },
    /** Drops typical furniture into every labelled room (around the label), to be dragged into place. */
    furnishRooms() {
      if (!Array.isArray(this.state.siteObjects)) this.state.siteObjects = [];
      this.state.siteObjects = this.state.siteObjects.filter((o) => !isFurniture(o));
      let n = 0; const add = (kind, x, y, extra) => { const F = { desk: { w: 1600, h: 800 }, chair: { w: 500, h: 500 }, sofa: { w: 1600, h: 800 }, table: { w: 2400, h: 1100, seats: 8 }, kitchen: { w: 2400, h: 600 }, wc: { w: 450, h: 750 }, basin: { w: 550, h: 450 }, 'reception-desk': { w: 2000, h: 800 } }[kind]; this.state.siteObjects.push({ id: 'fu-' + Date.now().toString(36) + (n++), kind, x: Math.round(x / 50) * 50, y: Math.round(y / 50) * 50, rot: 0, label: '', ...F, ...(extra || {}) }); };
      for (const l of (this.state.roomLabels || [])) {
        const k = l.kind || 'office';
        if (k === 'office') { add('desk', l.x - 800, l.y - 1200); add('sofa', l.x - 800, l.y + 500); }
        else if (k === 'meeting') add('table', l.x - 1200, l.y - 550);
        else if (k === 'kitchenette') add('kitchen', l.x - 1200, l.y + 300);
        else if (k === 'wc') { add('wc', l.x - 225, l.y - 900); add('basin', l.x + 400, l.y - 200); }
        else if (k === 'reception') { add('reception-desk', l.x - 1000, l.y - 900); add('sofa', l.x - 800, l.y + 600); }
      }
      this.notify('Furniture added around each room label. Drag each piece into place, Delete removes one.');
    },
    hasFurniture() { return (this.state.siteObjects || []).some(isFurniture); },
    siteObjectName(o) { return { building: 'Existing building', parking: 'Parking space', area: 'Marked area', overlay: 'Overlay sketch', desk: 'Desk + chair', chair: 'Chair', sofa: 'Sofa', table: 'Meeting table', kitchen: 'Kitchen units', wc: 'WC', basin: 'Basin', 'reception-desk': 'Reception desk', path: 'Path / drive', fence: 'Fence / boundary', tree: 'Tree', text: 'Text', north: 'North arrow' }[o.kind] || o.kind; },
    uploadSiteImage(ev) {
      const f = ev.target.files && ev.target.files[0]; if (!f) return; ev.target.value = '';
      const img = new Image(); const url = URL.createObjectURL(f);
      img.onload = () => {
        const max = 1600; const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        const dataUrl = c.toDataURL('image/jpeg', 0.8);
        if (dataUrl.length > 700000) { this.notify('That image is too detailed to store with the design. Try a smaller crop.'); return; }
        // default: 1 image px = 25mm, centred behind the building
        const w = c.width * 25, h = c.height * 25;
        this.state.siteImage = { dataUrl, x: Math.round((this.state.width - w) / 2), y: Math.round((this.state.depth - h) / 2), w, h, opacity: 0.6, pxW: c.width, pxH: c.height };
        this.planSheet = 'site'; this.notify('Map added. Use Calibrate (two clicks on a known distance) to set its scale.');
      };
      img.src = url;
    },
    removeSiteImage() { this.state.siteImage = null; this.calib = null; },
    applyCalibration() {
      const c = this.calib, im = this.state.siteImage; if (!c || c.pts.length < 2 || !im) return;
      const real = parseFloat(c.distance) * 1000; if (!(real > 0)) { this.notify('Enter the real distance in metres'); return; }
      const [a, b] = c.pts; const drawn = Math.hypot(b.x - a.x, b.y - a.y); if (!(drawn > 0)) return;
      const f = real / drawn; // scale the image about the first click so that point stays put
      im.w = Math.round(im.w * f); im.h = Math.round(im.h * f); im.x = Math.round(a.x + (im.x - a.x) * f); im.y = Math.round(a.y + (im.y - a.y) * f);
      this.calib = null; this.planTool = 'select'; this.notify('Map scaled: ' + (f * 25).toFixed(0) + 'mm per image pixel');
    },
    // ── AI exterior mockup (Recraft, /api/mockup) ──
    buildMockupPrompt() {
      const s = this.state; if (!s) return '';
      const W = (s.width / 1000).toFixed(1), D = (s.depth / 1000).toFixed(1), H = (s.height / 1000).toFixed(1);
      const isSig = s.tier !== 'classic'; const canopy = isSig && s.hasCanopy !== false, deck = isSig && s.hasDecking !== false;
      const cladNames = { 'western-red-cedar': 'western red cedar timber cladding', 'anthracite-steel': 'anthracite grey standing-seam steel cladding', 'grey-steel': 'light grey steel cladding', 'composite-latte': 'latte coloured vertical composite slatted cladding', 'composite-coffee': 'dark coffee brown vertical composite slatted cladding (narrow vertical slats)', 'composite-grey': 'grey vertical composite slatted cladding', 'composite-sage': 'sage green vertical composite slatted cladding', 'composite-chartwell': 'chartwell green vertical composite slatted cladding' };
      const clad = s.cladding || {}; const front = cladNames[clad.front || 'anthracite-steel'] || 'anthracite steel cladding'; const side = cladNames[clad.left || clad.front || 'anthracite-steel'] || front;
      const defs = { ...(this.appData.components?.doors || {}), ...(this.appData.components?.windows || {}) };
      let bifold = 0, sliding = 0, single = 0, windows = 0;
      for (const c of (s.components || [])) { const cat = defs[c.type]?.category || ''; if (c.type.includes('bifold')) bifold++; else if (cat === 'sliding') sliding++; else if (cat === 'single') single++; else windows++; }
      const doors = [bifold ? `${bifold} wide anthracite aluminium bi-fold door${bifold > 1 ? 's' : ''}` : '', sliding ? `${sliding} large anthracite aluminium sliding glass door${sliding > 1 ? 's' : ''}` : '', single ? `${single} glazed single door${single > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
      const large = isLargeBuilding(s);
      const parts = [
        `Photorealistic exterior photograph of a ${large ? 'large single-storey modern commercial garden building' : 'modern garden office building'} with a ${roofInfo(s).type === 'flat' ? 'flat roof' : roofInfo(s).type === 'dual' ? 'shallow dual-pitched roof' : 'shallow mono-pitched roof'}, ${W}m wide by ${D}m deep, ${H}m high${roofInfo(s).type !== 'flat' ? ` at the eaves (${(roofInfo(s).ridgeHeight / 1000).toFixed(1)}m at the ridge)` : ''}, built by Garden Office Buildings UK.`,
        `${front.charAt(0).toUpperCase() + front.slice(1)} on the front${side !== front ? `, ${side} on the sides` : ' and sides'}.`,
        doors ? `Front elevation with ${doors}${windows ? ` and ${windows} slim fixed window${windows > 1 ? 's' : ''}` : ''}.` : '',
        canopy ? 'Integrated front canopy overhang with recessed downlights in the soffit' + (deck ? ' and a matching composite decking strip along the front.' : '.') : (deck ? 'Composite decking strip along the front.' : 'Flush front with no canopy.'),
        'Thin dark fascia, warm interior lighting glowing through the glass, neat lawn and planting, UK garden, soft late afternoon light, eye-level three-quarter view, 35mm lens, architectural photography.',
        (s.customNotes?.mockupNotes || '').trim(),
      ];
      return parts.filter(Boolean).join(' ');
    },
    openMockup() { this.showExportMenu = false; this.mockup.open = true; this.mockup.error = ''; if (!this.mockup.prompt) this.mockup.prompt = this.buildMockupPrompt(); this.loadRecraftStyle(); },
    async loadRecraftStyle() {
      if (this.mockup.styleId || !window.firebase || !firebase.firestore) return;
      try { const d = await firebase.firestore().collection('settings').doc('recraft').get(); if (d.exists && d.data().styleId) this.mockup.styleId = d.data().styleId; } catch (e) { /* offline */ }
    },
    async trainRecraftStyle() {
      this.mockup.styleBusy = true; this.mockup.error = '';
      try {
        const r = await fetch('/api/mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create-style' }) });
        let j = null; try { j = await r.json(); } catch (e) { j = {}; } if (!r.ok) throw new Error((j && j.error) || `Mockup service ${r.status}: ${r.statusText}`);
        this.mockup.styleId = j.styleId;
        try { await firebase.firestore().collection('settings').doc('recraft').set({ styleId: j.styleId, trainedAt: new Date().toISOString(), photos: j.photos }, { merge: true }); } catch (e) { /* keep for this session */ }
        this.notify(`House style trained from ${j.photos} real building photos`);
      } catch (e) { this.mockup.error = e.message; }
      this.mockup.styleBusy = false;
    },
    async generateMockup() {
      if (this.mockup.busy) return; this.mockup.busy = true; this.mockup.error = '';
      try {
        const r = await fetch('/api/mockup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'generate', prompt: this.mockup.prompt || this.buildMockupPrompt(), styleId: this.mockup.styleId || undefined, n: 1 }) });
        let j = null; try { j = await r.json(); } catch (e) { j = {}; } if (!r.ok) throw new Error((j && j.error) || `Mockup service ${r.status}: ${r.statusText}`);
        for (const im of (j.images || [])) this.mockup.images.unshift({ src: `data:${im.mime};base64,${im.b64}`, mime: im.mime, at: Date.now(), styled: !!this.mockup.styleId });
        if (j.credits !== undefined) this.mockup.credits = j.credits;
      } catch (e) { this.mockup.error = e.message; }
      this.mockup.busy = false;
    },
    mockupFileName(im) { const n = (this.state.customer?.name || 'design').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, ''); return `Mockup-${n}-${new Date(im.at).toISOString().slice(0, 10)}-${String(im.at).slice(-4)}.png`; },
    downloadMockup(im) { const a = document.createElement('a'); a.href = im.src; a.download = this.mockupFileName(im); document.body.appendChild(a); a.click(); a.remove(); },
    async saveMockupToProject(im) {
      const cid = this.state.customerId || this.currentProject?.customerId;
      if (!cid) { this.mockup.error = 'Link this design to a customer first, then the mockup can be saved to their files.'; return; }
      try {
        const blob = await (await fetch(im.src)).blob();
        const file = new File([blob], this.mockupFileName(im), { type: im.mime });
        const id = await uploadFile(cid, file, this.userName());
        const j = this.currentProject; if (j && j.customerId === cid) await firebase.firestore().collection('customers').doc(cid).collection('files').doc(id).update({ projectName: j.name, projectId: j.id }).catch(() => {});
        im.saved = true; this.notify('Mockup saved to the customer files');
      } catch (e) { this.mockup.error = 'Save failed: ' + e.message; }
    },
    exportSitePlanPDF() {
      this.showExportMenu = false; const was = this.planSheet; this.planSheet = 'site'; this.planSelection = null;
      this.$nextTick(() => { const svg = document.querySelector('#drawing-canvas svg'); if (svg) exportDrawingPDF(this.state, svg.outerHTML, 'Site plan'); this.planSheet = was; });
    },
    deletePlanSelection() {
      const s = this.planSelection; if (!s) return;
      if (s.type === 'wall') this.state.partitions = this.state.partitions.filter((p) => p.id !== s.id);
      else if (s.type === 'door') { const p = this.state.partitions.find((x) => x.id === s.id); if (p && p.doors) p.doors.splice(s.j, 1); }
      else if (s.type === 'label') this.state.roomLabels = this.state.roomLabels.filter((l) => l.id !== s.id);
      else if (s.type === 'site') this.state.siteObjects = (this.state.siteObjects || []).filter((o) => o.id !== s.id);
      this.planSelection = null;
    },
    planSelectionText() {
      const s = this.planSelection; if (!s) return '';
      if (s.type === 'wall') { const p = this.state.partitions.find((x) => x.id === s.id); return p ? `Wall ${p.dir === 'h' ? 'left-to-right' : 'front-to-back'}, ${(p.len / 1000).toFixed(2)}m${p.loadBearing ? ', load-bearing' : ''}` : ''; }
      if (s.type === 'door') return 'Door';
      if (s.type === 'label') { const l = this.state.roomLabels.find((x) => x.id === s.id); return l ? `Label "${l.text}"` : ''; }
      if (s.type === 'site') { const o = (this.state.siteObjects || []).find((x) => x.id === s.id); return o ? this.siteObjectName(o) + (o.w ? ` ${(o.w / 1000).toFixed(1)}m x ${(o.h / 1000).toFixed(1)}m` : o.r ? ` ${(o.r * 2 / 1000).toFixed(1)}m canopy` : '') + ' (drag to move, corner to resize)' : ''; }
      return '';
    },
    addPartitionDoor(p) { if (!Array.isArray(p.doors)) p.doors = []; p.doors.push({ pos: 0.5, swing: 'a', flipped: false }); },
    removePartitionDoor(p, j) { p.doors.splice(j, 1); },
    addRoomLabel() {
      if (!Array.isArray(this.state.roomLabels)) this.state.roomLabels = [];
      this.state.roomLabels.push({ id: 'rl-' + Date.now(), text: 'Office', kind: 'office', x: Math.round(this.state.width / 2 / 50) * 50, y: Math.round(this.state.depth / 2 / 50) * 50 });
    },
    removeRoomLabel(i) { this.state.roomLabels.splice(i, 1); },
    /** Quick start for a commercial layout: a left-to-right corridor wall pair down the middle with rooms either side. */
    addCorridorLayout() {
      const w = this.state.width, d = this.state.depth;
      const corridor = 1500, half = Math.round((d - corridor) / 2 / 50) * 50;
      this.state.partitions = [
        { id: 'pw-c1', dir: 'h', x: 150, y: half, len: w - 300, label: 'corridor wall (rear side)', doors: [], loadBearing: d > 5000 },
        { id: 'pw-c2', dir: 'h', x: 150, y: half + corridor, len: w - 300, label: 'corridor wall (front side)', doors: [], loadBearing: d > 5000 },
      ];
      const roomW = 4000; const n = Math.max(1, Math.floor((w - 300) / roomW)); const rw = Math.round((w - 300) / n / 50) * 50;
      for (let i = 1; i < n; i++) {
        this.state.partitions.push({ id: 'pw-r' + i, dir: 'v', x: 150 + i * rw, y: 150, len: half - 150, label: '', doors: [], loadBearing: false });
        this.state.partitions.push({ id: 'pw-f' + i, dir: 'v', x: 150 + i * rw, y: half + corridor, len: d - 150 - (half + corridor), label: '', doors: [], loadBearing: false });
      }
      // one door per room onto the corridor
      for (let i = 0; i < n; i++) {
        this.state.partitions[0].doors.push({ pos: (i + 0.5) / n, swing: 'b', flipped: false });
        this.state.partitions[1].doors.push({ pos: (i + 0.5) / n, swing: 'a', flipped: false });
      }
      this.state.roomLabels = [];
      for (let i = 0; i < n; i++) {
        this.state.roomLabels.push({ id: 'rl-r' + i, text: `Office ${i + 1}`, x: 150 + i * rw + rw / 2, y: half / 2 });
        this.state.roomLabels.push({ id: 'rl-f' + i, text: `Office ${n + i + 1}`, x: 150 + i * rw + rw / 2, y: half + corridor + (d - half - corridor) / 2 });
      }
      this.state.roomLabels.push({ id: 'rl-corr', text: 'Corridor', x: w / 2, y: half + corridor / 2 + 60 });
      this.notify(`Corridor layout: ${n * 2} rooms either side of a ${corridor / 1000}m corridor`);
    },

    removeRoom(index) {
      if (this.state.rooms.length > 1) {
        this.state.rooms.splice(index, 1);
      }
    },

    addExternalFeature(type, elevation) {
      elevation = elevation || 'front';
      // Default positions: lights at 1/4 and 3/4 of the relevant dimension, sockets in middle
      const dimLength = elevation === 'front' ? this.state.width : this.state.depth;
      let defaultX;
      if (type === 'upDownLight') {
        // Stagger lights so they don't overlap
        const existingLights = this.state.externalFeatures.filter(f => f.type === 'upDownLight' && f.elevation === elevation);
        defaultX = existingLights.length % 2 === 0
          ? Math.round(dimLength * 0.25 / 50) * 50
          : Math.round(dimLength * 0.75 / 50) * 50;
      } else {
        defaultX = Math.round(dimLength * 0.5 / 50) * 50;
      }

      // Default Y positions: lights near top of wall, sockets lower
      const defaultY = type === 'upDownLight' ? 1600 : 800; // mm from ground (lights 1600, Liam 19 Sep 2026: 1800 was too high)

      this.state.externalFeatures.push({
        id: 'feat-' + (this.nextFeatureId++),
        type,
        elevation,
        x: defaultX,
        y: defaultY
      });
    },

    removeExternalFeature(id) {
      this.state.externalFeatures = this.state.externalFeatures.filter(f => f.id !== id);
    },

    addAcUnit(type) {
      const isInternal = type === 'internal';
      const x = isInternal
        ? Math.round((this.state.width - 800 - 200) / 50) * 50
        : Math.round(this.state.width / 2 / 50) * 50;
      const y = isInternal
        ? 200
        : Math.round((this.state.depth + 500) / 50) * 50;
      this.state.acUnits.push({
        id: 'ac-' + (this.nextAcUnitId++),
        type,
        x,
        y,
        w: 700,
        h: 300,
        rotated: false,
      });
    },

    removeAcUnit(id) {
      this.state.acUnits = this.state.acUnits.filter(u => u.id !== id);
    },

    addDrawingLabel() {
      this.state.drawingLabels.push({
        id: 'lbl-' + (this.nextLabelId++),
        text: 'Label',
        fontSize: 150,
        color: '#000000',
        x: 5000,
        y: 2000,
        arrowEnabled: false,
        arrowX: 5500,
        arrowY: 2300,
      });
    },

    removeDrawingLabel(id) {
      this.state.drawingLabels = this.state.drawingLabels.filter(l => l.id !== id);
    },

    onPartitionChange() {
      const partition = this.state.structuralExtras.partition;
      if (partition !== 'none' && this.state.rooms.length === 1) {
        const splitWidth = Math.round(this.state.width * 0.6 / 50) * 50;
        this.state.rooms[0].widthMm = splitWidth;
        this.state.rooms.push({
          label: partition === 'toilet' ? 'WC' : 'Storage',
          widthMm: this.state.width - splitWidth,
          labelOffsetX: 0,
          labelOffsetY: 0,
        });
      } else if (partition === 'none' && this.state.rooms.length > 1) {
        this.state.rooms = [{ label: this.state.rooms[0].label, widthMm: this.state.width, labelOffsetX: 0, labelOffsetY: 0 }];
      }
    },

    onPartitionRoomTypeChange() {
      const typeLabels = {
        'storage': 'Storage',
        'wc': 'WC',
        'shower': 'Shower'
      };
      this.state.partitionRoom.label = typeLabels[this.state.partitionRoom.type] || 'Room';
    },

    generateEmail() {
      if (!this.appData.emailTemplates) return;
      const template = this.appData.emailTemplates[this.selectedEmailTemplate];
      if (!template) return;

      const s = this.state;
      const price = this.price;
      const isSig = s.tier === 'signature';
      const firstName = (s.customer?.name || 'Customer').trim(); // full given name in the greeting (Liam 19 Sep 2026)
      // External sizes EXCLUDE the canopy/decking (Liam 2026-09-05); say so on
      // Signature builds so the customer reads the footprint correctly.
      const hasCanopyOrDeck = isSig && (s.hasCanopy !== false || s.hasDecking !== false);
      const dims = `${(s.width/1000).toFixed(1)}m x ${(s.depth/1000).toFixed(1)}m x ${(s.height/1000).toFixed(2).replace(/0$/, '')}m`
        + (hasCanopyOrDeck ? ` (plus the ${((s.overhangDepth || 400)/1000).toFixed(1)}m canopy and decking to the front)` : '');
      const buildingTypeLower = (s.buildingType || 'garden office building').toLowerCase();

      // Handle custom paragraph
      const customParagraph = s.customNotes?.email?.trim()
        ? '\n\n' + s.customNotes.email.trim()
        : '';

      // Days/time
      const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const today = new Date();
      const todayDayOfWeek = dayNames[today.getDay()];
      let visitDayOfWeek = '';
      if (s.survey?.visitDate) {
        const visitDate = new Date(s.survey.visitDate + 'T12:00:00');
        visitDayOfWeek = dayNames[visitDate.getDay()];
      }
      const hour = today.getHours();
      const todayTimeOfDay = hour < 12 ? 'morning' : 'afternoon';

      const salesRep = s.survey?.salesRep || s.survey?.surveyorName || 'Richard';

      // Opening paragraph (post-visit)
      let openingParagraph;
      if (s.survey?.visitedShowroom) {
        openingParagraph = `Hope all is well. It was great to meet you${visitDayOfWeek ? ' on ' + visitDayOfWeek : ''} at our showroom to discuss your ${buildingTypeLower} project.`;
      } else {
        openingParagraph = `Hope all is well. Thank you for having ${salesRep} visit${visitDayOfWeek ? ' on ' + visitDayOfWeek : ''}, he said it was great to meet to discuss your ${buildingTypeLower} project.`;
      }

      // ─── Discount paragraph ───
      let discountParagraph = '';
      const discount = s.discount || {};
      if (discount.type !== 'none' && discount.amount > 0 && price?.discount > 0) {
        const discountFormatted = '£' + price.discount.toLocaleString('en-GB');
        const discountReason = discount.description || 'discount';
        if (discountReason.toLowerCase().includes('ambassador')) {
          discountParagraph = `\n\nI also wanted to mention that we've recently launched a new Ambassador Scheme. As local completed projects are incredibly valuable for us, we're offering a reduction for customers who are happy, once the build is complete, to allow up to two prospective customers to view the building by appointment. Given you are so local to us and would make a fantastic case study for our business, I've included a ${discountFormatted} ${discountReason} on your quote.`;
        } else {
          discountParagraph = `\n\nWe've included a ${discountFormatted} ${discountReason} on your quote.`;
        }
      }
      // Legacy ambassador support
      if (s.survey?.ambassadorEligible && !discountParagraph) {
        let discountAmount = '£2,000';
        if (price && price.totalIncVat >= 40000) discountAmount = '£4,000';
        else if (price && price.totalIncVat >= 30000) discountAmount = '£3,000';
        discountParagraph = `\n\nI also wanted to mention that we've recently launched a new Ambassador Scheme. As local completed projects are incredibly valuable for us, we're offering a reduction for customers who are happy, once the build is complete, to allow up to two prospective customers to view the building by appointment. Given you are so local to us and would make a fantastic case study for our business, I've included a ${discountAmount} discount on your quote.`;
      }

      // ─── Exclusions: bulleted section (Liam's 2026-08-24 format) ───
      const hasBathroom = !!(s.bathroom?.enabled && s.bathroom?.type);
      // Same list as the quote PDF + sheet (paidDirectlyItems), in email form.
      const exclusionBullets = paidDirectlyItems(s).map((it) => `* ${it.label} - ${it.detail.charAt(0).toLowerCase() + it.detail.slice(1)}`);
      const exclusionsParagraph =
        'Excluded from our price are the following, but we will arrange and liaise throughout the project, we just ask that you pay the contractors directly:\n\n'
        + exclusionBullets.join('\n');

      // ─── Deposit next steps ───
      let depositNextSteps = 'We will also arrange a visit from our registered electrician to assess the electrical connection.';
      if (s.bathroom?.enabled && s.bathroom?.type) {
        depositNextSteps = 'We will also arrange visits from our registered electrician and plumber to assess the electrical and utility connections.';
      }
      if (s.landscaping?.required) {
        const landscapeReason = s.landscaping.reason === 'custom'
          ? (s.landscaping.customReason || 'preparation works')
          : (s.landscaping.reason || 'preparation works');
        depositNextSteps = depositNextSteps.replace(/\.$/, '') + `, as well as our landscaper, who can assist with the ${landscapeReason}.`;
      } else if (s.foundationType === 'concrete-landscaper') {
        depositNextSteps = depositNextSteps.replace(/\.$/, '') + ', and our landscaper, to assess the concrete base and any pre- or post-build landscaping works.';
      }

      // ─── Height upgrade paragraph (preliminary) ───
      let heightUpgradeParagraph = '';
      if (s.height > 2500) {
        const heightM = (s.height / 1000).toFixed(2).replace(/0$/, '');
        heightUpgradeParagraph = `\n\nI've also included an external height of ${heightM}m, which we recommend for buildings of this size. Our standard buildings are 2.5m in height, but for larger buildings, the additional height provides a much more comfortable space. Depending on the position of the building in relation to boundaries, planning permission may be required, which is something we can assist with and is a very straightforward process. Should you not require the additional height and would prefer 2.5m, please let me know and I'll provide an updated quote.`;
      }

      // ─── Planning paragraph ───
      let planningParagraph = '';
      if (s.planning?.required && s.planning.reasons?.length > 0) {
        const reasonLabels = {
          'height': 'the building exceeds 2.5m in height',
          'conservation': 'you are in a conservation area',
          'boundary': 'the building is within 2m of a boundary',
          'maisonette': 'the property is a maisonette',
          'listed': 'the property is a listed building',
          'article4': 'the property is subject to an Article 4 direction',
          'other': s.planning.customReason || 'other circumstances apply'
        };
        const activeReasons = s.planning.reasons.map(r => reasonLabels[r]).filter(Boolean);
        let reasonText = '';
        if (activeReasons.length === 1) {
          reasonText = activeReasons[0];
        } else if (activeReasons.length === 2) {
          reasonText = activeReasons.join(' and ');
        } else {
          reasonText = activeReasons.slice(0, -1).join(', ') + ', and ' + activeReasons[activeReasons.length - 1];
        }
        planningParagraph = `\n\nAs ${reasonText}, planning permission will be required. We work closely with a planning consultant and can handle this for you. We will produce a full set of drawings with elevations and all necessary information for the proposed building/surrounding area and these are then forwarded to our planning consultant who submits the application on your/our behalf. This costs £950 + local council fee (usually £258). Should you wish to proceed we require £250 upfront and £700 once the application is ready for submission. The £250 payment will go towards the building and act as a holding deposit.`;
      }

      // Showroom offer
      const showroomOffer = "Please also let me know if you'd like to visit our showroom or a previous local project to see one of our buildings first-hand.";

      // ─── Cladding helper ───
      const getCladdingLabel = (key) => {
        const labels = {
          'western-red-cedar': 'Western red cedar cladding',
          'anthracite-steel': 'Anthracite steel cladding',
          'grey-steel': 'Grey steel cladding',
          'composite-latte': 'Composite slatted cladding in latte colour',
          'composite-coffee': 'Composite slatted cladding in coffee colour',
          'composite-grey': 'Composite slatted cladding in grey',
          'composite-sage': 'Composite slatted cladding in sage green',
          'composite-chartwell': 'Composite slatted cladding in chartwell green',
        };
        return labels[key] || 'premium cladding';
      };

      // ─── Building includes: detailed bullet list (post-visit) ───
      const buildFeatures = [];

      // Signature canopy/decking - only when the design actually has them (Colgan (2), 30 Sep 2026: 'less canopy/decking')
      const hasCanopyNow = isSig && s.hasCanopy !== false;
      const hasDeckingNow = isSig && s.hasDecking !== false;
      if (hasCanopyNow) buildFeatures.push('Signature integrated canopy on front of building with down lights');
      if (hasDeckingNow) buildFeatures.push('Signature integrated decking on front of building');
      if (isSig && !hasCanopyNow && !hasDeckingNow) buildFeatures.push('Signature range, built without the canopy and decking (flush front)');

      // Cladding per side (group same types)
      const clad = s.cladding || {};
      const sides = { front: 'front', left: 'left side', right: 'right side', rear: 'rear' };
      const cladGroups = {};
      for (const [side, label] of Object.entries(sides)) {
        const type = clad[side] || 'anthracite-steel';
        if (!cladGroups[type]) cladGroups[type] = [];
        cladGroups[type].push(label);
      }
      const sidesPhrase = (list) => {
        const set = new Set(list);
        const both = set.has('left side') && set.has('right side');
        if (both && set.has('rear') && set.has('front')) return 'all sides';
        if (both && set.has('rear')) return 'sides and rear';
        if (both && set.has('front')) return 'front and sides';
        if (both) return 'sides';
        return list.join(' and ');
      };
      for (const [type, sideList] of Object.entries(cladGroups)) {
        buildFeatures.push(`${getCladdingLabel(type)} on ${sidesPhrase(sideList)}`);
      }

      // Component definitions — needed by the corner line and the
      // doors & windows list below.
      const allDefs = { ...this.appData.components?.doors, ...this.appData.components?.windows };

      // ─── Open/closed corners (signature fronts only) ───
      // cornerLeft/cornerRight are explicit UI state; the explanatory second
      // sentence is only added when we can name what actually meets at that
      // corner (a component on the side wall + the front component nearest
      // that corner).
      if (isSig && (s.cornerLeft === 'open' || s.cornerRight === 'open')) {
        const kindOf = (comp) => {
          const cat = allDefs[comp.type]?.category || '';
          return (cat === 'sliding' || cat === 'bifold' || cat === 'single') ? 'door' : 'window';
        };
        const comps = s.components || [];
        const describeOpenCorner = (side) => {
          const other = side === 'left' ? 'right' : 'left';
          let line = `Open corner on front ${side}, closed corner on front ${other}.`;
          const sideComps = comps.filter((c) => c.elevation === side);
          const sideComp = sideComps.find((c) => kindOf(c) === 'door') || sideComps[0];
          const frontComps = comps.filter((c) => c.elevation === 'front');
          const frontComp = frontComps.length
            ? frontComps.reduce((best, c) => {
                const edge = (comp) => {
                  const w = comp.customWidth || allDefs[comp.type]?.width || 900;
                  return side === 'left' ? comp.positionX : s.width - (comp.positionX + w);
                };
                return edge(c) < edge(best) ? c : best;
              })
            : null;
          if (sideComp && frontComp) {
            line += ` The open corner on the front ${side} will be where the ${kindOf(sideComp)} on the ${side}, and ${kindOf(frontComp)} on the front, meet together to form an 'open corner'.`;
          }
          return line;
        };
        if (s.cornerLeft === 'open' && s.cornerRight === 'open') {
          buildFeatures.push('Open corners on front left and front right');
        } else {
          buildFeatures.push(describeOpenCorner(s.cornerLeft === 'open' ? 'left' : 'right'));
        }
      }

      // External height
      const heightM = (s.height / 1000).toFixed(2).replace(/0$/, '');
      { const ri = roofInfo(s); buildFeatures.push(ri.type === 'flat' ? `${heightM}m external height (${s.height > 2500 ? 'upgraded' : 'standard'})` : `${heightM}m external height at the eaves, ${(ri.ridgeHeight / 1000).toFixed(2)}m at the ridge`); if (ri.type !== 'flat') buildFeatures.push(`${ri.label} (about ${ri.pitchDeg}°), EPDM covered, in place of our standard flat roof`); }

      // Internal finish
      buildFeatures.push('Internal wall finish: plaster-boarded, plastered and decorated white');
      buildFeatures.push(`Laminate flooring (${s.flooring === 'light-grey' ? 'Light Grey' : 'Natural Oak'}) and skirting board`);

      // Electrical spec
      const sqm = (s.width / 1000) * (s.depth / 1000);
      let downlights = 4;
      if (sqm > 32) downlights = 12;
      else if (sqm > 24) downlights = 10;
      else if (sqm > 15) downlights = 8;
      else if (sqm > 9) downlights = 6;

      const sockets = 5;

      let lightingZones = 1;
      if (s.straightPartition?.enabled) lightingZones++;
      if (s.partitionRoom?.enabled) lightingZones++;

      let electricalDesc = `Complete internal electrical works including ${downlights} x dimmable LED downlights`;
      if (lightingZones > 1) {
        electricalDesc += `, ${lightingZones} x internal lighting zones on separate switches`;
      }
      if (isSig && s.hasCanopy !== false) {
        const spotlights = Math.floor(s.width / 1000);
        electricalDesc += `, ${spotlights} x external downlights in canopy soffit`;
      }
      electricalDesc += `, ${sockets} x double plug sockets, and 1 x network connection port`;
      buildFeatures.push(electricalDesc);

      // Doors & windows
      const compDoors = [];
      const compWindows = [];
      for (const comp of (s.components || [])) {
        const def = allDefs[comp.type];
        const widthM = ((comp.customWidth || def?.width || 900) / 1000).toFixed(1);
        const cat = def?.category || '';
        if (cat === 'sliding' || cat === 'bifold' || cat === 'single') {
          let desc = 'sliding door';
          if (comp.type.includes('bifold')) desc = 'bi-fold door';
          else if (comp.type.includes('french')) desc = 'French doors';
          else if (comp.type.includes('single-cladded')) desc = 'secret cladded door';
          else if (comp.type.includes('single')) desc = 'single opening door';
          compDoors.push(`${widthM}m wide ${desc}`);
        } else if (cat === 'slot') {
          compWindows.push(`${widthM}m x 0.45m slot window${def?.hasOpener ? ' (opening)' : ' (fixed)'}`);
        } else {
          const opener = def?.hasOpener ? ' (with top opening window)' : '';
          compWindows.push(`${widthM}m wide ${cat === 'fullHeight' ? 'full height ' : ''}window${opener}`);
        }
      }
      const doorWindowParts = [];
      for (const d of compDoors) doorWindowParts.push(`1 x ${d}`);
      for (const w of compWindows) doorWindowParts.push(`1 x ${w}`);
      if (doorWindowParts.length > 0) {
        buildFeatures.push(doorWindowParts.join(', '));
      }

      // Foundation. 'concrete-landscaper' deliberately gets NO includes line —
      // that base is customer-paid and lives in the exclusions list instead.
      const foundationLabels = {
        'ground-screw': 'Ground screw foundation system (installed by our team)',
        'concrete-base': 'Concrete base foundation (installed by our team)',
        'concrete-pile': 'Concrete pile foundation system (installed by our team)',
        'concrete-existing': 'Existing concrete base foundation',
        'concrete-others': 'Existing concrete base foundation (to be installed by others)',
        'hybrid': 'Hybrid foundation: existing concrete base + ground screws'
      };
      if (s.foundationType !== 'concrete-landscaper') {
        buildFeatures.push(foundationLabels[s.foundationType] || 'Ground screw foundation system');
      }

      // Internal walls drawn on the plan
      { const ps = partitionSummary(s); if (ps.count) buildFeatures.push(`Internal partition walls (${ps.count} wall${ps.count === 1 ? '' : 's'}, ${ps.metres.toFixed(1)}m in total${ps.glazedMetres ? `, of which ${ps.glazedMetres.toFixed(1)}m glazed` : ''}) with ${ps.doors} interior door${ps.doors === 1 ? '' : 's'}, plastered and decorated both sides, creating the rooms shown on the drawing${s.partitionsAcoustic ? ', each wall acoustically insulated with a double layer of board for sound privacy between rooms' : ''}`); }
      { const rs = roomSchedule(s); if (rs.rooms) buildFeatures.push(`Room schedule as drawn: ${this.roomScheduleText()}`); for (const it of rs.items) { if (['wc', 'shower', 'kitchenette'].includes(it.kind)) buildFeatures.push(`${it.baseLabel}${it.count > 1 ? ` (x${it.count})` : ''}: ${it.description.replace(/\.$/, '')}`); } }
      // Partition
      if (s.straightPartition?.enabled) {
        const leftLabel = s.straightPartition.leftLabel || 'Office';
        const rightLabel = s.straightPartition.rightLabel || 'Storage';
        const doorNote = s.straightPartition.hasDoor ? ' with interior door' : '';
        buildFeatures.push(`Internal partition wall${doorNote} to create separate ${leftLabel.toLowerCase()} and ${rightLabel.toLowerCase()} spaces`);
      } else if (s.partitionRoom?.enabled) {
        const roomLabel = (s.partitionRoom.label || 'room').toLowerCase();
        const prDoor = s.partitionRoom.hasDoor === false ? ', with no internal door (accessed from outside only)' : ' with interior door';
        buildFeatures.push(`Internal partition wall${prDoor} to create separate ${roomLabel} space`);
      }

      // Bathroom
      if (s.bathroom?.enabled && s.bathroom?.type) {
        if (s.bathroom.type === 'wc') {
          buildFeatures.push('WC suite with toilet, small vanity basin, extractor fan, tiling, and all internal plumbing');
        } else if (s.bathroom.type === 'bathroom') {
          buildFeatures.push('Bathroom suite with toilet, vanity basin, shower tray with glass screen, extractor fan, heated towel rail, tiling, and all internal plumbing');
        }
      }

      // AC
      if (s.extras?.acUnit && s.extras.acUnit !== 'none') {
        buildFeatures.push((s.extras.acUnit === 'premium'
          ? 'Premium air conditioning unit with app control (heating and cooling)'
          : 'Standard air conditioning unit (heating and cooling)') + ' - not included in the total, paid directly to our air con installer');
      }

      const buildingIncludes = 'Your building includes:\n\n' + buildFeatures.map(f => `   - ${f}`).join('\n');

      // ─── Building includes: flowing paragraph (preliminary) ───
      const paragraphParts = [];
      if (isSig) {
        let canopyDesc = 'our signature canopy/decking feature';
        if (s.cornerLeft === 'closed' && s.cornerRight === 'closed') canopyDesc += ' with closed side screens';
        else if (s.cornerLeft === 'open' && s.cornerRight === 'open') canopyDesc += ' with open corners';
        paragraphParts.push(canopyDesc);
      }
      paragraphParts.push((foundationLabels[s.foundationType] || 'ground screw foundation system').toLowerCase());
      const frontClad = getCladdingLabel(clad.front || 'anthracite-steel').toLowerCase();
      const sideClad = getCladdingLabel(clad.left || clad.right || 'anthracite-steel').toLowerCase();
      if (frontClad === sideClad) {
        paragraphParts.push(`${frontClad} on all sides`);
      } else {
        paragraphParts.push(`${frontClad} on the front of the building and ${sideClad} on the sides and rear`);
      }
      paragraphParts.push(`${heightM}m external height`);
      if (s.straightPartition?.enabled) {
        const leftLabel = (s.straightPartition.leftLabel || 'office').toLowerCase();
        const rightLabel = (s.straightPartition.rightLabel || 'storage').toLowerCase();
        const doorNote = s.straightPartition.hasDoor ? ' with interior door' : '';
        paragraphParts.push(`internal partition wall${doorNote} to create separate ${leftLabel} and ${rightLabel} spaces`);
      }
      paragraphParts.push('plastered and decorated internal finish');
      paragraphParts.push('all internal electrical works');
      if (isSig) paragraphParts.push('external canopy downlights');
      // Door/window summary for paragraph
      const dwSummaryParts = [];
      if (compDoors.length > 0) dwSummaryParts.push(`${compDoors.length} x main ${compDoors[0]}`);
      if (compWindows.length > 0) dwSummaryParts.push(`${compWindows.length} x additional window${compWindows.length > 1 ? 's' : ''}`);
      if (dwSummaryParts.length > 0) {
        paragraphParts.push(`and door/window combination as discussed per our specification (${dwSummaryParts.join(' and ')} - configuration TBC)`);
      }
      const buildingIncludesParagraph = 'This includes ' + paragraphParts.join(', ') + '.';

      const replacements = {
        '{customerFirstName}': firstName,
        '{customerName}': s.customer?.name || '',
        '{buildingType}': s.buildingType,
        '{buildingTypeLower}': buildingTypeLower,
        '{dimensions}': dims,
        '{tier}': isSig ? 'Signature' : 'Classic',
        '{address}': s.customer?.address || '[Address]',
        '{visitDate}': s.survey?.visitDate || '[Date TBC]',
        '{visitTime}': s.survey?.visitTime || '[Time TBC]',
        '{deliveryDate}': s.deliveryDate || '[TBC]',
        '{customParagraph}': customParagraph,
        '{salesRep}': salesRep,
        '{todayDayOfWeek}': todayDayOfWeek,
        '{todayTimeOfDay}': todayTimeOfDay,
        '{openingParagraph}': openingParagraph,
        '{discountParagraph}': discountParagraph,
        '{buildingIncludes}': buildingIncludes,
        '{buildingIncludesParagraph}': buildingIncludesParagraph,
        '{showroomOffer}': showroomOffer,
        '{exclusionsParagraph}': exclusionsParagraph,
        '{depositNextSteps}': depositNextSteps,
        '{heightUpgradeParagraph}': heightUpgradeParagraph,
        '{planningParagraph}': planningParagraph,
        '{useCase}': buildingTypeLower,
      };

      let body = template.body;
      for (const [key, val] of Object.entries(replacements)) {
        body = body.replaceAll(key, val);
      }

      this.emailSubject = '';
      this.emailBody = body;
    },

    async copyEmail() {
      try {
        const rich = await copyRichText(this.emailBody);
        this.notify(rich
          ? 'Email copied — paste into Gmail with formatting and links'
          : 'Rich copy unavailable in this browser — plain text copied');
        this.markQuoteSent();
      } catch {
        this.notify('Copy failed — select the text and copy manually');
      }
    },

    copyEmailPlain() {
      navigator.clipboard.writeText(this.emailBody).then(() => { this.notify('Email copied as plain text'); this.markQuoteSent(); });
    },

    /** Copying a quote email is the moment the quote goes out: move a
     *  "Quote in progress" project (stage 0) on to "Quote sent" (stage 1). */
    async markQuoteSent() {
      if (!['quoteEmail', 'preliminaryQuoteEmail'].includes(this.selectedEmailTemplate)) return;
      const j = this.currentCloudId && this.cloudDesigns.find((d) => d.id === this.currentCloudId);
      if (!j || stageOf(j) !== 0 || !this.cloudReady) return;
      try {
        await updateProject(j.id, { stage: 1, stageName: stageName(1), jobStatus: 'quote' });
        j.stage = 1; j.stageName = stageName(1);
        if (j.customerId) addNote(j.customerId, { body: 'Quote email copied - stage moved to Quote sent', kind: 'stage', projectId: j.id, projectName: j.name }, this.userName()).catch(() => {});
        this.notify('Project moved to "Quote sent"');
      } catch (e) { console.warn('markQuoteSent', e); }
    },

    saveConfig() {
      const json = JSON.stringify(this.state, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.state.customer?.name
        ? `GOB-Config-${this.state.customer.name.replace(/\s+/g, '-')}.json`
        : 'GOB-Config.json';
      a.click();
      URL.revokeObjectURL(url);
      this.notify('Configuration saved');
    },

    loadConfig() {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          this.state = ensureStateDefaults(JSON.parse(text));
          this.nextCompId = 100 + (this.state.components?.length || 0);
          this.nextFeatureId = 1000 + (this.state.externalFeatures?.length || 0);
          this.nextAcUnitId = 2000 + (this.state.acUnits?.length || 0);
          this.nextLabelId = 3000 + (this.state.drawingLabels?.length || 0);
          this.notify('Configuration loaded: ' + (this.state.customer?.name || file.name));
        } catch (err) {
          alert('Invalid configuration file: ' + err.message);
        }
      });
      input.click();
    },

    exportQuotePDF() {
      this.showExportMenu = false;
      generateQuotePDF(this.state, this.price);
    },

    exportDrawingPDF() {
      this.showExportMenu = false;
      const svg = document.querySelector('#drawing-canvas svg');
      if (!svg) {
        this.notify('No drawing to export');
        return;
      }
      exportDrawingPDF(this.state, svg.outerHTML);
    },

    async exportBothPDFs() {
      this.showExportMenu = false;
      
      const svg = document.querySelector('#drawing-canvas svg');
      if (!svg) {
        // No drawing available, just export quote
        generateQuotePDF(this.state, this.price);
        this.notify('Quote exported (no drawing available)');
        return;
      }
      
      try {
        await generateCombinedPDF(this.state, this.price, svg.outerHTML);
        this.notify('Exported Quote + Drawing Pack (versioned)');
      } catch (err) {
        console.error('Combined export failed:', err);
        this.notify('Export failed. Try exporting separately.');
      }
    },

    // Alternative: Export as truly separate files (useful for testing)
    async exportSeparatePDFs() {
      this.showExportMenu = false;
      
      // Export quote PDF
      generateQuotePDF(this.state, this.price);
      
      // Short delay to allow first download to start
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Export drawing PDF
      const svg = document.querySelector('#drawing-canvas svg');
      if (svg) {
        exportDrawingPDF(this.state, svg.outerHTML);
        this.notify('Exported Quote + Drawing PDFs separately');
      } else {
        this.notify('Quote exported, but no drawing available');
      }
    },

    generateCustomerNumber() {
      // Try to get last customer number from localStorage
      const lastNumber = localStorage.getItem('gobLastCustomerNumber');
      let newNumber;
      
      if (lastNumber) {
        // Increment last number
        const lastNum = parseInt(lastNumber.replace(/\D/g, ''), 10);
        newNumber = 'GOB-' + String(lastNum + 1).padStart(4, '0');
      } else {
        // Use timestamp-based for first time
        const timestamp = Date.now();
        const shortId = timestamp.toString().slice(-6);
        newNumber = 'GOB-' + shortId;
      }
      
      // Store for next time
      localStorage.setItem('gobLastCustomerNumber', newNumber);
      return newNumber;
    },

    async createGoogleSheet() {
      this.showExportMenu = false;
      
      // ─── VALIDATION ───
      const missing = [];
      if (!this.state.customer?.name?.trim()) missing.push('Customer Name');
      if (!this.state.customer?.address?.trim()) missing.push('Customer Address');
      
      if (missing.length > 0) {
        this.notify('⚠️ Please fill in: ' + missing.join(', '));
        return;
      }
      
      // Auto-fill date if empty
      if (!this.state.customer.date) {
        this.state.customer.date = new Date().toISOString().split('T')[0];
      }
      
      // Auto-generate customer number if empty
      if (!this.state.customer.number) {
        this.state.customer.number = this.generateCustomerNumber();
      }
      
      // Sanity check on price (optional warning)
      if (this.price && this.price.totalIncVat) {
        const total = this.price.totalIncVat;
        if (total < 15000) {
          const proceed = confirm(`⚠️ Warning: Total price is £${(total/1000).toFixed(1)}k - this seems low for a garden office. Continue anyway?`);
          if (!proceed) return;
        } else if (total > 60000) {
          const proceed = confirm(`⚠️ Warning: Total price is £${(total/1000).toFixed(1)}k - this seems high for a garden office. Continue anyway?`);
          if (!proceed) return;
        }
      }
      
      // Map cladding keys to readable names (use data if available, fallback to key)
      const getCladLabel = (key) => {
        const def = this.appData.cladding?.types?.[key];
        if (def) return def.label.toLowerCase();
        return key || 'anthracite grey steel';
      };
      
      // Find cladding upgrade prices from price object
      const getCladdingPrice = (side) => {
        const upgrade = this.price.claddingUpgrades?.find(u => u.label.toLowerCase().includes(side));
        return upgrade ? upgrade.price : 0;
      };
      
      // Build components list for doors/windows
      const componentsList = (this.state.components || []).map(c => {
        const allDefs = { ...this.appData.components?.doors, ...this.appData.components?.windows };
        const def = allDefs[c.type];
        // Use custom width if set, otherwise default from definition
        const width = c.customWidth && c.customWidth > 0 ? c.customWidth : (def?.width || 900);
        return {
          type: c.type,
          width: width,
          description: def?.quoteDescription || def?.label || c.type,
          elevation: c.elevation || 'front',
          handleSide: c.handleSide || 'right',
          price: def?.upgradePrice || 0
        };
      });
      
      // Build extras list
      const extrasList = (this.price.extras || []).map(e => ({
        label: e.label,
        baseLabel: e.baseLabel || e.label,
        qty: e.qty || 1,
        unitPrice: e.unitPrice !== undefined ? e.unitPrice : e.price,
        price: e.price,
        section: e.section || 'internal',
        paidSeparately: !!e.paidSeparately,
        paidTo: e.paidTo || '',
        description: e.description || ''
      }));
      
      // Build deductions list
      const deductionsList = (this.price.deductions || []).map(d => ({
        label: d.label,
        price: d.price
      }));
      
      // Build quote data from state and price
      const quoteData = {
        // Customer
        customerName: this.state.customer?.name || '',
        customerNumber: this.state.customer?.number || '',
        date: formatDateUK(this.state.customer?.date || new Date().toISOString().split('T')[0]),
        address: this.state.customer?.address || '',
        addressLines: this.addressLines(),
        
        // Building
        width: this.state.width,
        depth: this.state.depth,
        height: this.state.height,
        tier: this.state.tier,
        buildingType: this.state.buildingType || 'Garden Office Building',
        
        // Pricing
        basePrice: this.price.basePrice,
        
        // Cladding
        frontCladding: getCladLabel(this.state.cladding?.front),
        rightCladding: getCladLabel(this.state.cladding?.right),
        leftCladding: getCladLabel(this.state.cladding?.left),
        rearCladding: getCladLabel(this.state.cladding?.rear),
        rightCladdingPrice: getCladdingPrice('right'),
        leftCladdingPrice: getCladdingPrice('left'),
        
        // Corners (Signature only)
        cornerLeft: this.state.cornerLeft === 'closed' ? 'Closed' : 'Open',
        cornerRight: this.state.cornerRight === 'closed' ? 'Closed' : 'Open',
        hasCanopy: this.state.hasCanopy !== false,
        hasDecking: this.state.hasDecking !== false,
        canopyDepth: this.state.overhangDepth || 400,
        deckingDepth: this.state.deckingDepth || 400,
        
        // Who asked for it (the sheet is shared with them so it opens for Guillaume too)
        requesterEmail: (this.user && this.user.email) || '',
        // Flooring as chosen on the design
        flooring: this.state.flooring === 'light-grey' ? 'Light Grey' : 'Natural Oak',
        // Foundation
        foundationType: this.state.foundationType || 'ground-screw',
        // Arranged by us, paid directly to the contractor (one list shared with the PDF + email)
        paidDirectly: paidDirectlyItems(this.state),
        foundationPrice: this.state.foundationType === 'ground-screw' ? 1200 : 0,
        
        // Components (doors/windows)
        components: componentsList,
        
        // Component upgrades (door/window upgrades beyond standard)
        componentUpgrades: (this.price.componentUpgrades || []).map(u => ({
          label: u.label,
          price: u.price
        })),
        
        // Height upgrade
        heightUpgrade: this.price.heightUpgrade > 0 ? {
          price: this.price.heightUpgrade,
          label: this.price.heightUpgradeLabel
        } : null,
        
        // Extras
        extras: extrasList,
        
        // Deductions
        deductions: deductionsList,
        
        // Partition
        partitionRoom: this.state.partitionRoom?.enabled ? {
          enabled: true,
          type: this.state.partitionRoom.type,
          width: this.state.partitionRoom.width,
          depth: this.state.partitionRoom.depth,
          label: this.state.partitionRoom.label
        } : null,
        
        // Bathroom suite
        bathroom: this.state.bathroom?.enabled ? {
          enabled: true,
          type: this.state.bathroom.type,
          notes: this.state.bathroom.notes || ''
        } : null,
        
        // Installation
        installationPrice: this.price.installation || 6000,
        
        // Totals
        subtotal: this.price.subtotalExVat + this.price.installation,
        discount: this.price.discount || 0,
        discountLabel: this.price.discountLabel || this.state.discount?.description || 'Discount',
        total: this.price.totalIncVat,
        
        // Internal walls (multi-room)
        partitions: partitionSummary(this.state),
        roof: roofInfo(this.state),
        roomSchedule: (() => { const rs = roomSchedule(this.state); return { rooms: rs.rooms, text: this.roomScheduleText(), plumbed: rs.plumbed }; })(),
        largeBuilding: isLargeBuilding(this.state),
        // Straight partition
        straightPartition: this.state.straightPartition?.enabled ? {
          enabled: true,
          hasDoor: this.state.straightPartition.hasDoor || false,
          leftLabel: this.state.straightPartition.leftLabel || 'Office',
          rightLabel: this.state.straightPartition.rightLabel || 'Storage',
        } : null,

        // Payment schedule
        paymentSchedule: (this.price.paymentSchedule || []).map(ps => ({
          label: ps.label,
          amount: ps.amount
        })),

        // Custom notes
        quoteNotes: this.state.customNotes?.quote || '',

        // Drawing number
        drawingNumber: this.state.customNotes?.drawingNumber || '',

        // Planning
        planning: this.state.planning?.required ? {
          required: true,
          reasons: this.state.planning.reasons || [],
          customReason: this.state.planning.customReason || ''
        } : null,
      };
      
      this.notify('Creating Google Sheet...');
      
      try {
        const response = await fetch('/api/create-quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(quoteData)
        });

        const result = await response.json();

        if (result.success) {
          this.notify('Google Sheet created!');
          window.open(result.url, '_blank');
        } else {
          this.notify('Error: ' + (result.error || 'Unknown error'));
        }
      } catch (err) {
        this.notify('Error creating Google Sheet. Please try again.');
        console.error('Google Sheets error:', err);
      }
    },

    printDrawing() {
      this.showExportMenu = false;
      const svg = document.querySelector('#drawing-canvas svg');
      if (!svg) return;
      const win = window.open('', '_blank');
      win.document.write(`<!DOCTYPE html><html><head><title>${this.printFileName('Drawing')}</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;}svg{max-width:100%;max-height:100vh;}</style></head><body>${cleanSvgForOutput(svg.outerHTML)}</body></html>`);
      win.document.close();
      win.print();
    },

    notify(msg) {
      const el = document.getElementById('notification');
      if (el) {
        el.textContent = msg;
        el.classList.add('show');
        setTimeout(() => el.classList.remove('show'), 2500);
      }
    },

    // ─── CLOUD SAVE METHODS ───
    async refreshCloudDesigns() {
      if (!this.cloudReady) return;
      this.cloudLoading = true;
      this.cloudError = null;
      try {
        this.cloudDesigns = await listDesigns();
      } catch (err) {
        console.error('Cloud list error:', err);
        this.cloudError = 'Failed to load designs: ' + err.message;
      } finally {
        this.cloudLoading = false;
      }
    },

    async saveToCloud() {
      const name = this.cloudSaveName.trim();
      if (!name) return;
      this.cloudLoading = true;
      this.cloudError = null;
      try {
        const docId = await this.withTimeout(saveDesign(name, this.state, this.userName(), this.currentCloudId || ''), 15000);
        this.currentCloudId = docId;
        this.currentCloudName = name;
        this.cloudSaveName = '';
        this.notify('Saved: ' + name);
        this.markSaved();
        await this.refreshCloudDesigns();
      } catch (err) {
        console.error('Cloud save error:', err);
        if (this.isNetworkError(err)) { this.currentCloudName = name; this.queueOutbox(); }
        else this.cloudError = 'Failed to save: ' + err.message;
      } finally {
        this.cloudLoading = false;
      }
    },

    async updateCloudSave() {
      if (!this.currentCloudId) return;
      this.cloudLoading = true;
      this.cloudError = null;
      try {
        if (this.outbox.some((o) => o.id === this.currentCloudId)) throw Object.assign(new Error('Waiting in the outbox'), { code: 'unavailable' });
        await this.withTimeout(updateDesign(this.currentCloudId, this.currentCloudName, this.state, this.userName(), this.price && typeof this.price.totalIncVat === 'number' ? this.price.totalIncVat : null), 15000);
        this.notify('Saved: ' + this.currentCloudName);
        this.markSaved();
        await this.refreshCloudDesigns();
      } catch (err) {
        console.error('Cloud update error:', err);
        if (this.isNetworkError(err)) this.queueOutbox();
        else this.cloudError = 'Failed to update: ' + err.message;
      } finally {
        this.cloudLoading = false;
      }
    },

    async loadFromCloud(design) {
      this.cloudLoading = true;
      this.cloudError = null;
      try {
        const loadedState = await loadDesign(design.id);
        this.state = ensureStateDefaults(loadedState);
        this.currentCloudId = design.id;
        this.currentCloudName = design.name;
        this.blankDesign = false;
        this.bomLines = []; this.orders = []; // never show another job's materials
        // Reset ID counters
        this.nextCompId = 100 + (this.state.components?.length || 0);
        this.nextFeatureId = 1000 + (this.state.externalFeatures?.length || 0);
        this.nextAcUnitId = 2000 + (this.state.acUnits?.length || 0);
        this.nextLabelId = 3000 + (this.state.drawingLabels?.length || 0);
        this.$nextTick(() => { this.resetUndo(); this.markSaved(); this.initSketch(); });
        this.notify('Loaded: ' + design.name);
      } catch (err) {
        console.error('Cloud load error:', err);
        this.cloudError = 'Failed to load: ' + err.message;
      } finally {
        this.cloudLoading = false;
      }
    },

    async deleteFromCloud(design) {
      if (!confirm(`Delete "${design.name}"? This cannot be undone.`)) return;
      this.cloudLoading = true;
      this.cloudError = null;
      try {
        await deleteDesign(design.id);
        if (this.currentCloudId === design.id) {
          this.currentCloudId = null;
          this.currentCloudName = '';
        }
        this.notify('Deleted: ' + design.name);
        await this.refreshCloudDesigns();
      } catch (err) {
        console.error('Cloud delete error:', err);
        this.cloudError = 'Failed to delete: ' + err.message;
      } finally {
        this.cloudLoading = false;
      }
    },

    formatCloudDate(date) {
      if (!date) return '';
      const d = date instanceof Date ? date : new Date(date);
      const now = new Date();
      const diff = now - d;
      if (diff < 60000) return 'Just now';
      if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
      if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
      if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    },

    // ─── SURVEY METHODS ───
    markSurveyComplete() {
      if (!this.state.survey) {
        this.state.survey = {};
      }
      this.state.survey.completed = true;
      this.state.survey.completedDate = new Date().toLocaleDateString('en-GB');
      this.notify('Survey marked as complete');
    },

    applySurveyToQuote() {
      const applied = [];

      // Apply cladding preferences
      if (this.state.survey?.claddingPreference) {
        const pref = this.state.survey.claddingPreference;
        if (pref === 'cedar-front-only') {
          this.state.cladding.front = 'western-red-cedar';
          this.state.cladding.left = 'anthracite-steel';
          this.state.cladding.right = 'anthracite-steel';
          applied.push('Cladding (cedar front)');
        } else if (pref === 'cedar-front-sides') {
          this.state.cladding.front = 'western-red-cedar';
          this.state.cladding.left = 'western-red-cedar';
          this.state.cladding.right = 'western-red-cedar';
          this.state.cladding.rear = 'anthracite-steel';
          applied.push('Cladding (cedar front + sides)');
        } else if (pref === 'cedar-all') {
          this.state.cladding.front = 'western-red-cedar';
          this.state.cladding.left = 'western-red-cedar';
          this.state.cladding.right = 'western-red-cedar';
          this.state.cladding.rear = 'western-red-cedar';
          applied.push('Cladding (cedar all round)');
        } else if (pref === 'composite') {
          this.state.cladding.front = 'composite-coffee';
          applied.push('Cladding (composite front)');
        }
      }

      // Apply door preferences
      if (this.state.survey?.doorPreference) {
        const doorPref = this.state.survey.doorPreference;
        // Remove existing doors first
        this.state.components = this.state.components.filter(c => {
          const def = this.appData.components?.doors?.[c.type];
          return !def; // Keep non-doors
        });

        const doorMap = {
          'sliding-2.5m': 'sliding-door-2500',
          'bifold-2.5m': 'bifold-2700',
          'bifold-3.5m': 'bifold-3500',
          'bifold-4m': 'bifold-4500',
          'french-doors': 'single-glazed-door',
          'secret-door': 'single-cladded-door',
        };

        const doorType = doorMap[doorPref];
        if (doorType && this.appData.components?.doors?.[doorType]) {
          const def = this.appData.components.doors[doorType];
          const pos = Math.round((this.state.width / 2 - def.width / 2) / 50) * 50;
          const surveyComp = {
            id: 'comp-' + (this.nextCompId++),
            type: doorType,
            elevation: 'front',
            positionX: Math.max(0, pos),
            label: def.label,
          };
          if (doorType.includes('sliding') || doorType.includes('single')) {
            surveyComp.handleSide = 'right';
          }
          this.state.components.push(surveyComp);
          applied.push('Door (' + def.label + ')');
        }
      }

      // Apply AC preference
      if (this.state.survey?.acPreference) {
        this.state.extras.acUnit = 'standard';
        applied.push('Air conditioning');
      }

      // Apply survey extras checkboxes
      if (this.surveyExtras.heating) {
        this.state.extras.heater = Math.max(1, this.state.extras.heater || 0);
        applied.push('Panel heater');
      }
      if (this.surveyExtras.externalSockets) {
        this.state.extras.externalSocket = Math.max(1, this.state.extras.externalSocket || 0);
        applied.push('External socket');
      }
      if (this.surveyExtras.upDownLights) {
        this.state.extras.upDownLight = Math.max(2, this.state.extras.upDownLight || 0);
        applied.push('Up/down lights');
      }
      if (this.surveyExtras.additionalDecking) {
        this.state.structuralExtras.additionalDecking = Math.max(4, this.state.structuralExtras.additionalDecking || 0);
        applied.push('Additional decking');
      }
      if (this.surveyExtras.cat6) {
        this.state.extras.cat6Point = Math.max(2, this.state.extras.cat6Point || 0);
        applied.push('CAT6 points');
      }
      if (this.surveyExtras.partition) {
        this.state.structuralExtras.partition = 'with-door';
        this.onPartitionChange();
        applied.push('Partition wall');
      }
      if (this.surveyExtras.toilet) {
        this.state.structuralExtras.partition = 'toilet';
        this.onPartitionChange();
        applied.push('WC/Bathroom');
      }

      // Set delivery date from preferred delivery
      if (this.state.survey?.preferredDelivery && !this.state.customer.date) {
        this.state.customer.date = this.state.survey.preferredDelivery;
        applied.push('Delivery date');
      }

      if (applied.length > 0) {
        this.notify('Applied to design: ' + applied.join(', '));
      } else {
        this.notify('No preferences to apply — fill in Site Visit Notes first');
      }
    },

    // Site Sketch methods
    initSketch() {
      const canvas = document.getElementById('site-sketch-canvas');
      if (!canvas) return;
      
      this.sketchCtx = canvas.getContext('2d');
      
      // Load saved sketch if exists (clear first: the canvas now lives in the sidebar and is re-initialised per design)
      this.sketchCtx.clearRect(0, 0, canvas.width, canvas.height);
      if (this.state.survey?.siteSketch) {
        const img = new Image();
        img.onload = () => {
          this.sketchCtx.drawImage(img, 0, 0);
        };
        img.src = this.state.survey.siteSketch;
      }
      if (canvas.dataset.sketchInit) return; // listeners already attached
      canvas.dataset.sketchInit = '1';
      
      // Drawing event listeners
      canvas.addEventListener('mousedown', this.startDrawing);
      canvas.addEventListener('mousemove', this.draw);
      canvas.addEventListener('mouseup', this.stopDrawing);
      canvas.addEventListener('mouseout', this.stopDrawing);
      
      // Touch support
      canvas.addEventListener('touchstart', this.handleTouch);
      canvas.addEventListener('touchmove', this.handleTouch);
      canvas.addEventListener('touchend', this.stopDrawing);
    },

    startDrawing(e) {
      this.isDrawing = true;
      const canvas = e.target;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      
      this.sketchCtx.beginPath();
      this.sketchCtx.moveTo(x, y);
      this.sketchCtx.strokeStyle = this.sketchColour;
      this.sketchCtx.lineWidth = this.sketchLineWidth;
      this.sketchCtx.lineCap = 'round';
      this.sketchCtx.lineJoin = 'round';
    },

    draw(e) {
      if (!this.isDrawing) return;
      const canvas = e.target;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      
      this.sketchCtx.lineTo(x, y);
      this.sketchCtx.stroke();
    },

    stopDrawing() {
      if (this.isDrawing) {
        this.isDrawing = false;
        this.saveSketch();
      }
    },

    handleTouch(e) {
      e.preventDefault();
      const touch = e.touches[0];
      const mouseEvent = new MouseEvent(
        e.type === 'touchstart' ? 'mousedown' : 'mousemove',
        { clientX: touch.clientX, clientY: touch.clientY }
      );
      e.target.dispatchEvent(mouseEvent);
    },

    clearSketch() {
      const canvas = document.getElementById('site-sketch-canvas');
      if (!canvas || !this.sketchCtx) return;
      this.sketchCtx.clearRect(0, 0, canvas.width, canvas.height);
      this.saveSketch();
    },

    saveSketch() {
      const canvas = document.getElementById('site-sketch-canvas');
      if (!canvas) return;
      if (!this.state.survey) this.state.survey = {};
      this.state.survey.siteSketch = canvas.toDataURL('image/png');
    },
  },

  mounted() {
    // Undo / redo shortcuts in the designer (native text undo inside inputs is left alone)
    document.addEventListener('keydown', (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' && e.key.toLowerCase() !== 'y') return;
      const t = e.target; const tag = (t && t.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      if (!this.designerView) return;
      e.preventDefault();
      if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) this.redo(); else this.undo();
    });
    // Close export menu on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.export-wrapper')) {
        this.showExportMenu = false;
      }
    });
    
    // Auto-fill date if empty (wait for state to be ready)
    this.$nextTick(() => {
      if (this.state && this.state.customer) {
        if (!this.state.customer.date) {
          this.state.customer.date = new Date().toISOString().split('T')[0];
        }
      }
    });
  },

  async created() {
    try {
      const [defaults, prices, components, cladding, emailTemplates] = await Promise.all([
        fetchJSON('data/defaults.json'),
        fetchJSON('data/prices.json'),
        fetchJSON('data/components.json'),
        fetchJSON('data/cladding.json'),
        fetchJSON('data/email-templates.json'),
      ]);

      this.appData = { prices, components, cladding, emailTemplates };
      this.state = ensureStateDefaults(JSON.parse(JSON.stringify(defaults)));
      this.appData.defaults = defaults;
      this.initOffline();
      // URL + draft restore runs once a staff user is signed in (see afterLogin)
      
      // Ensure survey and site objects exist
      if (!this.state.survey) {
        this.state.survey = {
          completed: false,
          completedDate: '',
          surveyorName: '',
          visitDate: '',
          salesRep: '',
          visitedShowroom: false,
          ambassadorEligible: false,
          useCase: '',
          budgetRange: '',
          preferredDelivery: '',
          claddingPreference: '',
          doorPreference: '',
          windowPreference: '',
          heatingPreference: '',
          acPreference: false,
          extrasNotes: '',
          competitorQuotes: '',
          urgency: 'normal',
          referralSource: '',
        };
      }
      // Ensure new survey fields exist for existing configs
      if (!this.state.survey.visitDate) this.state.survey.visitDate = '';
      if (!this.state.survey.salesRep) this.state.survey.salesRep = '';
      if (this.state.survey.visitedShowroom === undefined) this.state.survey.visitedShowroom = false;
      if (this.state.survey.ambassadorEligible === undefined) this.state.survey.ambassadorEligible = false;
      // Ensure partitionRoom object exists
      if (!this.state.partitionRoom) {
        this.state.partitionRoom = {
          enabled: false,
          corner: 'rear-left',
          width: 1500,
          depth: 1500,
          type: 'storage',
          label: 'Storage'
        };
      }
      // Ensure customNotes object exists
      if (!this.state.customNotes) {
        this.state.customNotes = {
          quote: '',
          email: '',
          drawing: ''
        };
      }
      // Ensure deductions object exists
      if (!this.state.deductions) {
        this.state.deductions = {
          removeDecking: false,
          useExistingFoundation: false
        };
      }
      // Ensure new structural extras exist
      if (this.state.structuralExtras.premiumFlooring === undefined) {
        this.state.structuralExtras.premiumFlooring = false;
      }
      if (this.state.structuralExtras.bifoldUpgrade === undefined) {
        this.state.structuralExtras.bifoldUpgrade = false;
      }
      // Ensure new electrical extras exist
      if (this.state.extras.tvMountingPrep === undefined) {
        this.state.extras.tvMountingPrep = false;
      }
      // Ensure externalFeatures array exists
      if (!this.state.externalFeatures) {
        this.state.externalFeatures = [];
      }
      // Ensure acUnits array exists
      if (!this.state.acUnits) {
        this.state.acUnits = [];
      }
      // Ensure drawingLabels array exists
      if (!this.state.drawingLabels) {
        this.state.drawingLabels = [];
      }
      // Ensure bathroom state exists
      if (!this.state.bathroom) {
        this.state.bathroom = {
          enabled: false,
          type: 'none',
          includeUtilityConnections: false,
          notes: ''
        };
      }
      if (!this.state.site.location) this.state.site.location = '';
      if (!this.state.site.parking) this.state.site.parking = '';
      if (!this.state.site.groundCondition) this.state.site.groundCondition = 'level-lawn';
      if (!this.state.site.structures) this.state.site.structures = '';
      if (!this.state.site.powerLocation) this.state.site.powerLocation = '';
      if (this.state.site.permittedDevelopment === undefined) this.state.site.permittedDevelopment = true;
      if (!this.state.site.planningNotes) this.state.site.planningNotes = '';
      if (this.state.site.accessCharge === undefined) this.state.site.accessCharge = 0;
      if (!this.state.site.accessChargeReason) this.state.site.accessChargeReason = '';
      if (!this.state.site.powerSource) this.state.site.powerSource = '';
      if (!this.state.site.powerDistance) this.state.site.powerDistance = '';
      if (!this.state.survey.partitionNotes) this.state.survey.partitionNotes = '';
      if (!this.state.survey.bathroomType) this.state.survey.bathroomType = '';
      if (!this.state.survey.bathroomNotes) this.state.survey.bathroomNotes = '';
      
      // Ensure primaryUse field exists
      if (this.state.primaryUse === undefined) this.state.primaryUse = '';
      if (this.state.primaryUseCustom === undefined) this.state.primaryUseCustom = '';

      // Auto-populate customer number if empty
      if (!this.state.customNotes.drawingNumber) {
        const counterKey = 'gob-customer-number';
        let nextNum = parseInt(localStorage.getItem(counterKey)) || 4500;
        this.state.customNotes.drawingNumber = `GOB-${nextNum}`;
        localStorage.setItem(counterKey, nextNum + 1);
      }

      this.nextCompId = 100 + (this.state.components?.length || 0);
      this.nextFeatureId = 1000 + (this.state.externalFeatures?.length || 0);

      initPricing(prices, components);

      // Initialize drag-drop for components
      this.$nextTick(() => {
        initComponentDrag(this, components);
        initPlanEditor(this);
      });

      this.loaded = true;
      console.log('GOB CRM loaded');

      // Initialize Firebase cloud saves + staff login. Firestore reads wait for the login.
      try {
        const fbReady = initFirebase();
        this.cloudReady = fbReady && isFirebaseReady();
      } catch (err) {
        console.warn('Firebase init skipped:', err.message);
        this.cloudReady = false;
      }
      if (authAvailable()) {
        // If the auth SDK never reports (blocked network, odd browser), show the login screen anyway.
        setTimeout(() => { if (!this.authReady) this.authReady = true; }, 6000);
        initAuth((u, err) => {
          this.user = u;
          this.authReady = true;
          if (err) this.loginError = err;
          if (u) this.afterLogin();
        });
      } else {
        // No auth SDK (offline / file:// testing): behave as before, no cloud.
        this.authReady = true;
        this.user = { email: 'offline', displayName: 'Offline' };
        this.afterLogin();
      }
    } catch (err) {
      console.error('Failed to initialise:', err);
      document.body.innerHTML = `<div style="padding:40px;font-family:Arial">
        <h2>Error loading GOB Configurator</h2>
        <p>${err.message}</p>
        <p>Make sure all data files are present in the /data/ folder.</p>
      </div>`;
    }
  },
}).mount('#app');

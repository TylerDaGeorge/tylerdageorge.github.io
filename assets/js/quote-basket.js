/* EIS Quote Basket v1. Client-side selections only, never a formal quotation. */
(function (win, doc) {
  'use strict';
  var KEY = 'eis.rfqBasket.v1';
  var VERSION = 1;
  var MAX_LINES = 25;
  var MAX_QTY = 999;
  var MAX_BYTES = 64000;
  var FIELDS = {
    cet: ['type', 'material', 'width', 'depth', 'height'],
    csc: ['width', 'depth', 'height', 'airflow', 'material', 'door', 'shelf', 'gauge']
  };
  var CET_ACCESSORIES = Object.freeze({
    NONE: 'None',
    SHELF: 'Lower shelf',
    CASTERS: 'Caster wheels with brakes',
    BOTH: 'Lower shelf + caster wheels with brakes'
  });
  const CET_SUFFIXES = Object.freeze({NONE:'', CASTERS:'-1', SHELF:'-2', BOTH:'-1-2'});
  const CASTER_SURCHARGE=187;
  function accessoryLabel(code) { return CET_ACCESSORIES[code] || CET_ACCESSORIES.NONE; }
  function hasCasters(code) { return code==='CASTERS'||code==='BOTH'; }
  function cetTopLabel(type) { return ({ST:'solid top',PT:'perforated top',LT:'laminate top','ESD-LT':'ESD laminate top'})[type]||type; }
  function isLaminate(type) { return type==='LT'||type==='ESD-LT'; }
  function cetMaterialLabel(material) { return ({SST:'304 stainless steel',SSTL:'316L stainless steel',WHT:'White',BLK:'Black'})[material]||material; }
  function validCetSurface(type,material) { return isLaminate(type)?['WHT','BLK'].includes(material):['ST','PT'].includes(type)&&['SST','SSTL'].includes(material); }
  function cetUnitPrice(catalog, options, quantity, accessories='NONE') {
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>5||options.type!=='ST'||options.material!=='SST'||!['NONE','CASTERS'].includes(accessories))return null;
    const tier=catalog?.prices?.[cetSku(options)];
    const value=Array.isArray(tier)?tier[quantity-1]:null;
    return Number.isFinite(value)&&value>=0?value+(hasCasters(accessories)?CASTER_SURCHARGE:0):null;
  }
  function cetSku(options, code='NONE') {
    if(!Object.prototype.hasOwnProperty.call(CET_SUFFIXES,code)) fail('Invalid CET options.');
    return 'CET-'+(isLaminate(options.type)?'LT':options.type)+'-'+options.material+'-'+options.width+'Wx'+options.depth+'Dx'+options.height+'H'+CET_SUFFIXES[code]+(options.type==='ESD-LT'?'-3':'');
  }
  // Retain the base SKU and exact existing notes on the wire for compatibility
  // with deployed RFQ Workers and idempotent retries. New Workers validate and
  // persist configuredSku; older Workers retain the accessory note.
  function accessoryPrefix(code) { return code && code !== 'NONE' ? 'CET options: ' + accessoryLabel(code) : ''; }
  function noteLimit(code) { var prefix = accessoryPrefix(code); return 500 - (prefix ? prefix.length + 1 : 0); }
  function wireItem(item) {
    var prefix = item.productFamily === 'cet' ? accessoryPrefix(item.accessories) : '';
    return {productFamily:item.productFamily, sku:item.productFamily==='cet'?cetSku(item.options):item.sku,
      quantity:item.quantity, options:item.options,
      ...(item.productFamily==='cet' && item.accessories!=='NONE' ? {configuredSku:item.sku} : {}),
      notes:prefix ? prefix + (item.notes ? '\n' + item.notes : '') : item.notes};
  }
  var volatileState = { version: VERSION, items: [] };
  var storageAvailable = true;
  var broken = false;
  var lastWarning = '';

  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function fail(message) { throw new Error(message); }
  function validQty(value) { return Number.isSafeInteger(value) && value > 0 && value <= MAX_QTY; }
  function normalizeOptions(family, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Missing configuration options.');
    var out = {};
    var keys = Object.keys(input);
    if (keys.some(function (key) { return FIELDS[family].indexOf(key) === -1; })) fail('Unexpected configuration field.');
    FIELDS[family].forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(input, key)) fail('Incomplete configuration: ' + key);
      var value = String(input[key]);
      if (!value || value.length > 60 || /[<>\u0000-\u001f]/.test(value)) fail('Invalid configuration value.');
      out[key] = value;
    });
    return out;
  }
  function checkItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Invalid basket item.');
    if (FIELDS[raw.productFamily] === undefined) fail('Unknown product family.');
    if (typeof raw.clientLineId !== 'string' || !/^[a-zA-Z0-9_-]{8,90}$/.test(raw.clientLineId)) fail('Invalid basket line ID.');
    if (typeof raw.sku !== 'string' || !/^[a-zA-Z0-9-]{5,120}$/.test(raw.sku) || raw.sku.indexOf(raw.productFamily.toUpperCase() + '-') !== 0) fail('Invalid SKU.');
    if (!validQty(raw.quantity)) fail('Invalid quantity in saved basket.');
    var accessories = raw.productFamily === 'cet' ? (raw.accessories === undefined ? 'NONE' : raw.accessories) : undefined;
    if (raw.productFamily === 'cet' && !Object.prototype.hasOwnProperty.call(CET_ACCESSORIES, accessories)) fail('Invalid CET options.');
    if (typeof raw.notes !== 'string' || raw.notes.length > noteLimit(accessories)) fail('Item notes are too long for the selected options.');
    var options = normalizeOptions(raw.productFamily, raw.options);
    var sku=raw.sku;
    if(raw.productFamily==='cet'){
      if(!validCetSurface(options.type,options.material))fail('Invalid CET worksurface or material.');
      var baseSku=cetSku(options), fullSku=cetSku(options,accessories);
      // Migrate valid previously saved base-SKU lines when they are read.
      if(sku!==baseSku && sku!==fullSku) fail('SKU does not match CET configuration.');
      sku=fullSku;
    }
    if (typeof raw.addedAt !== 'string' || isNaN(Date.parse(raw.addedAt))) fail('Invalid basket date.');
    if (typeof raw.updatedAt !== 'string' || isNaN(Date.parse(raw.updatedAt))) fail('Invalid basket date.');
    return {
      clientLineId: raw.clientLineId,
      productFamily: raw.productFamily,
      sku: sku,
      quantity: raw.quantity,
      ...(raw.productFamily === 'cet' ? {accessories: accessories} : {}),
      options: options,
      notes: raw.notes,
      addedAt: raw.addedAt,
      updatedAt: raw.updatedAt
    };
  }
  function checked(data) {
    if (!data || data.version !== VERSION || !Array.isArray(data.items) || data.items.length > MAX_LINES) fail('Unrecognized basket format.');
    var ids = {};
    var items = data.items.map(function (raw) {
      var item = checkItem(raw);
      if (ids[item.clientLineId]) fail('Duplicate basket line ID.');
      ids[item.clientLineId] = true;
      return item;
    });
    return { version: VERSION, items: items };
  }
  function read() {
    if (broken) fail(lastWarning || 'Cannot safely read the saved quote basket.');
    if (!storageAvailable) return copy(volatileState);
    try {
      var raw = win.localStorage.getItem(KEY);
      if (raw === null) return { version: VERSION, items: [] };
      if (raw.length > MAX_BYTES) fail('Saved quote basket is too large.');
      return checked(JSON.parse(raw));
    } catch (error) {
      if (error && (error.name === 'SecurityError' || error.name === 'NotSupportedError')) {
        storageAvailable = false;
        lastWarning = 'Browser storage is unavailable; your basket is temporary in this tab.';
        return copy(volatileState);
      }
      broken = true;
      lastWarning = 'Saved quote basket cannot be read safely. No existing selections were overwritten.';
      fail(lastWarning);
    }
  }
  function write(next) {
    next = checked(next);
    var payload = JSON.stringify(next);
    if (payload.length > MAX_BYTES) fail('Basket limit reached. Remove an item to continue.');
    if (storageAvailable) {
      try { win.localStorage.setItem(KEY, payload); }
      catch (error) {
        if (error && (error.name === 'SecurityError' || error.name === 'NotSupportedError')) {
          storageAvailable = false;
          volatileState = copy(next);
          lastWarning = 'Browser storage is unavailable; your basket is temporary in this tab.';
        } else {
          fail('Could not save the basket. Your previous selections have not been changed.');
        }
      }
    } else volatileState = copy(next);
    announce();
    return copy(next.items);
  }
  function generateId() {
    if (win.crypto && typeof win.crypto.randomUUID === 'function') return win.crypto.randomUUID();
    var bytes = new Uint8Array(16);
    if (!win.crypto || typeof win.crypto.getRandomValues !== 'function') fail('Secure item IDs are unavailable in this browser.');
    win.crypto.getRandomValues(bytes);
    return 'line_' + Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function makeItem(input, id, addedAt) {
    if (!input || FIELDS[input.productFamily] === undefined) fail('Select a supported product.');
    var now = new Date().toISOString();
    return checkItem({
      clientLineId: id || generateId(),
      productFamily: input.productFamily,
      sku: input.sku,
      quantity: Number(input.quantity),
      accessories: input.accessories,
      options: input.options,
      notes: input.notes == null ? '' : String(input.notes),
      addedAt: addedAt || now,
      updatedAt: now
    });
  }
  function sameOptions(a, b) {
    return a.productFamily === b.productFamily && a.sku === b.sku &&
      a.notes === b.notes && a.accessories === b.accessories && JSON.stringify(a.options) === JSON.stringify(b.options);
  }
  function mutate(fn) { var state = read(); var value = fn(state.items); write(state); return value; }
  function add(input) {
    var incoming = makeItem(input);
    return mutate(function (items) {
      var existing = items.find(function (item) { return sameOptions(item, incoming); });
      if (existing) {
        if (!validQty(existing.quantity + incoming.quantity)) fail('Maximum quantity per line is 999.');
        existing.quantity += incoming.quantity;
        existing.updatedAt = new Date().toISOString();
        return { clientLineId: existing.clientLineId, merged: true };
      }
      if (items.length >= MAX_LINES) fail('Quote basket holds at most 25 different lines.');
      items.push(incoming);
      return { clientLineId: incoming.clientLineId, merged: false };
    });
  }
  function replace(id, input) {
    return mutate(function (items) {
      var index = items.findIndex(function (item) { return item.clientLineId === id; });
      if (index < 0) fail('The original quote line is no longer in the basket.');
      var newItem = makeItem(input, id, items[index].addedAt);
      items[index] = newItem;
      return { clientLineId: id };
    });
  }
  function setQuantity(id, qty) {
    if (!validQty(qty)) fail('Enter a whole-number quantity from 1 to 999.');
    return mutate(function (items) {
      var item = items.find(function (x) { return x.clientLineId === id; });
      if (!item) fail('Quote line was not found.');
      item.quantity = qty; item.updatedAt = new Date().toISOString();
      return copy(item);
    });
  }
  function setNotes(id, notes) {
    if (typeof notes !== 'string' || notes.length > 500) fail('Notes must be 500 characters or fewer.');
    return mutate(function (items) {
      var item = items.find(function (x) { return x.clientLineId === id; });
      if (!item) fail('Quote line was not found.');
      if(notes.length > noteLimit(item.accessories)) fail('Item notes are too long for the selected options.');
      item.notes = notes; item.updatedAt = new Date().toISOString();
      return copy(item);
    });
  }
  function remove(id) {
    return mutate(function (items) {
      var index = items.findIndex(function (item) { return item.clientLineId === id; });
      if (index < 0) fail('Quote line was not found.');
      items.splice(index, 1);
      return true;
    });
  }
  function clear() { var result = write({ version: VERSION, items: [] }); broken = false; lastWarning = ''; announce(); return result; }
  function getItems() { return copy(read().items); }
  function count() { return getItems().length; }
  function status() { return { storageAvailable: storageAvailable, invalidSavedData: broken, warning: lastWarning }; }
  function announce() {
    var n = 0; try { n = count(); } catch (_) { /* Preserve corrupt storage without claiming an item count. */ }
    doc.querySelectorAll('[data-quote-count]').forEach(function (node) {
      node.textContent = String(n);
      node.hidden = n === 0;
    });
    doc.querySelectorAll('[data-basket-link]').forEach(function (node) {
      node.setAttribute('aria-label', 'Quote Basket, ' + n + ' line items');
    });
    win.dispatchEvent(new CustomEvent('eis:quote-basket-changed', { detail: { count: n } }));
  }
  var api = Object.freeze({
    add: add, replace: replace, setQuantity: setQuantity, setNotes: setNotes,
    remove: remove, clear: clear, getItems: getItems, count: count, status: status, refresh: announce, accessoryLabel: accessoryLabel, cetSku: cetSku, cetUnitPrice: cetUnitPrice, cetTopLabel: cetTopLabel, cetMaterialLabel: cetMaterialLabel, isLaminate: isLaminate, validCetSurface: validCetSurface, hasCasters: hasCasters, casterSurcharge: CASTER_SURCHARGE, noteLimit: noteLimit, wireItem: wireItem
  });
  win.EISQuoteBasket = api;
  win.addEventListener('storage', function (event) { if (event.key === KEY) announce(); });
  announce();
})(window, document);

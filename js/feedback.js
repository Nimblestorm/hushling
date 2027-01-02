/* The playtest form: its address, with whatever the game can fill in. No DOM. */
(function (root) {
  'use strict';
  var FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSdH6EtTs6zwyIIqhx8hePMfwV6LELYfQkg89v3PSMLWLY3MRQ/viewform?usp=pp_url';
  // Google's numbers for the two questions, from the form's pre-filled link
  var FIELDS = { version: '1567984891', room: '234567281' };
  function url(version, room, fields) {
    var ids = fields || FIELDS, values = { version: version, room: room };
    return Object.keys(values).reduce(function (u, k) {
      return ids[k] && values[k] ? u + '&entry.' + ids[k] + '=' + encodeURIComponent(values[k]) : u;
    }, FORM);
  }
  var api = { FORM: FORM, url: url };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Feedback = api;
})(this);

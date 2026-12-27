/*
 * /academy/: three small interactions over a page that reads without them.
 *
 *  - the real payment becomes two questions to tap through;
 *  - the tool list shows one moment at a time;
 *  - a returning learner sees their own progress, read from this browser's
 *    storage (written by /academy/app/, same origin). Nothing is sent.
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, props) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "on") node.addEventListener("click", props.on);
      else if (k in node) node[k] = props[k];
      else node.setAttribute(k, props[k]);
    });
    for (var i = 2; i < arguments.length; i += 1) if (arguments[i]) node.append(arguments[i]);
    return node;
  }

  /* 1. The payment: what can you tell, then what do the books record? */
  var box = $("ac-try-body");
  function show(nodes, focus) {
    box.replaceChildren.apply(box, nodes);
    if (focus) nodes[0].focus();
  }
  function lead(right, title, text) {
    return el("p", { tabIndex: -1 }, el("strong", { className: right ? "ac-yes" : "ac-no", textContent: title + " " }), text);
  }
  function choices(options) {
    return el.apply(null, ["div", { className: "ac-choices" }].concat(options.map(function (o) {
      return el("button", { type: "button", className: "ac-choice", textContent: o[0], on: o[1] });
    })));
  }
  function first(again) {
    show([
      el("p", { tabIndex: -1, textContent: "Did all 999,333 arrive?" }),
      choices([
        ["Yes, it says successful", function () { second(false); }],
        ["I can’t tell from this", function () { second(true); }]
      ])
    ], again === true);
  }
  function second(right) {
    show([
      lead(right, right ? "Right." : "That’s the trap.", "“Successful” only means the ledger accepted the payment. Look at what was delivered: 3,959 LRC."),
      el("p", { textContent: "So what goes in the books?" }),
      choices([["999,333", function () { last(false); }], ["3,959", function () { last(true); }]])
    ], true);
  }
  function last(right) {
    show([
      lead(right, right ? "Yes, 3,959." : "It should be 3,959.", "Always record what arrived. Trusting the stated amount would make the books about 250 times too high."),
      el("p", { textContent: "You just did the check NOSHASHI does." }),
      el("div", { className: "ac-try-links" },
        el("a", { href: "/academy/app/?lesson=a23", textContent: "See the full check" }),
        el("button", { type: "button", textContent: "Try again", on: function () { first(true); } }))
    ], true);
  }
  if (box) first();

  /* 2. The tools: one moment at a time. */
  var finder = $("ac-finder");
  if (finder) {
    var groups = Array.prototype.slice.call(finder.querySelectorAll("[data-moment]"));
    var chips = el("div", { className: "ac-chips", role: "group", "aria-label": "When do you need help?" });
    var pick = function (id) {
      groups.forEach(function (g, i) {
        var on = g.dataset.moment === id;
        g.hidden = !on;
        chips.children[i].setAttribute("aria-pressed", String(on));
      });
    };
    groups.forEach(function (g) {
      g.querySelector("h3").hidden = true;
      chips.append(el("button", { type: "button", className: "ac-choice", textContent: g.dataset.label, on: function () { pick(g.dataset.moment); } }));
    });
    finder.prepend(chips);
    pick(groups[0].dataset.moment);
    $("ac-finder-help").textContent = "When do you need help? Pick a moment, then a question.";
  }

  /* 3. Your own progress, if this browser has any. */
  try {
    var saved = JSON.parse(localStorage.getItem("academy.progress") || "null");
    var rows = Array.prototype.slice.call(document.querySelectorAll("[data-lesson]"));
    var passed = rows.filter(function (r) {
      return saved && saved.v === 1 && saved.lessons && saved.lessons[r.dataset.lesson] && saved.lessons[r.dataset.lesson].best >= 2;
    });
    if (passed.length) {
      passed.forEach(function (r) { r.querySelector("a").after(el("span", { className: "ac-done", textContent: "✓ Done" })); });
      var next = rows.filter(function (r) { return passed.indexOf(r) < 0; })[0];
      $("ac-progress").textContent = "You’ve finished " + passed.length + " of " + rows.length + " lessons on this device.";
      var link = $("ac-start");
      link.firstChild.textContent = next ? "Next: " + next.querySelector("a").textContent + " " : "Open your course ";
      link.href = next ? next.querySelector("a").getAttribute("href") : "/academy/app/?map=1";
    }
  } catch (e) { /* No storage: the page stays as written. */ }
})();

/*
 * ScholarVault site connector (12 Dec 2026).
 *
 * One line on a conference's own HTML site connects it to the dashboard:
 *   <script src="https://<scholarvault-app>/site-connect.js" data-conference="svacs-2027" defer></script>
 *
 * It reads GET /api/public/conference/<slug> from the same address it was loaded from (read-only, cached 5 min) and:
 *   - shows the organizer's live announcement (conference_banners, audience "all") as a strip at the top of the page,
 *     dismissible per visitor;
 *   - fills any element marked data-sv="…" with live facts: submission-closes, registration-closes, days-left,
 *     conference-day, trust-score;
 *   - marks submit buttons ([data-scholarvault-action="submit"]) as closed when the call is closed, and register
 *     buttons when registration is closed, so the site never takes an abstract after the deadline.
 * It writes nothing and sends no visitor data. If the dashboard can't be reached, the site stays exactly as it is.
 */
(function () {
  var me = document.currentScript;
  if (!me) return;
  var slug = me.getAttribute("data-conference");
  if (!slug) return;
  var origin = me.getAttribute("data-origin") || new URL(me.src).origin;
  var PROD = "https://app.scholarvault.in";

  function day(iso) {
    return iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";
  }
  function daysLeft(iso) {
    if (!iso) return "";
    var d = Math.ceil((Date.parse(iso) - Date.now()) / 86400000);
    return d < 0 ? "Closed" : d === 0 ? "Closes today" : d + (d === 1 ? " day left" : " days left");
  }

  function banner(a) {
    var key = "sv-banner-dismissed:" + slug + ":" + a.title;
    try {
      if (localStorage.getItem(key)) return;
    } catch (e) {}
    var bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.setAttribute("data-sv-banner", "");
    bar.style.cssText =
      "position:relative;z-index:9999;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 12px;padding:9px 44px;background:#fbf3e2;border-bottom:1px solid #e8d5ad;color:#1c1b18;font:500 14px/1.4 Inter,system-ui,sans-serif;text-align:center";
    var t = document.createElement("strong");
    t.textContent = a.title;
    bar.appendChild(t);
    if (a.body) {
      var b = document.createElement("span");
      b.style.color = "#4a4844";
      b.textContent = a.body;
      bar.appendChild(b);
    }
    if (a.action_url && a.action_label) {
      var link = document.createElement("a");
      link.href = a.action_url === "/dashboard/conferences/" + slug + "/submit" ? (me.getAttribute("data-submit-path") || "/submit-paper") : a.action_url.charAt(0) === "/" ? PROD + a.action_url : a.action_url;
      link.textContent = a.action_label + " \u2192";
      link.style.cssText = "color:#1c1b18;text-decoration:underline;text-underline-offset:3px";
      bar.appendChild(link);
    }
    var x = document.createElement("button");
    x.type = "button";
    x.setAttribute("aria-label", "Dismiss announcement");
    x.textContent = "\u00d7";
    x.style.cssText = "position:absolute;right:12px;top:50%;transform:translateY(-50%);border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#6b6a66";
    x.onclick = function () {
      bar.remove();
      try {
        localStorage.setItem(key, "1");
      } catch (e) {}
    };
    bar.appendChild(x);
    document.body.insertBefore(bar, document.body.firstChild);
  }

  function fill(c) {
    var facts = {
      "submission-closes": day(c.submissionCloses),
      "registration-closes": day(c.registrationCloses),
      "days-left": daysLeft(c.submissionCloses),
      "conference-day": day(c.starts),
      "trust-score": c.trust ? String(c.trust.score) : "",
    };
    var els = document.querySelectorAll("[data-sv]");
    for (var i = 0; i < els.length; i++) {
      var v = facts[els[i].getAttribute("data-sv")];
      if (v) els[i].textContent = v;
    }
    function closeAll(selector, label) {
      var bs = document.querySelectorAll(selector);
      for (var j = 0; j < bs.length; j++) {
        bs[j].setAttribute("aria-disabled", "true");
        bs[j].setAttribute("data-sv-closed", "");
        bs[j].title = label;
        bs[j].style.opacity = "0.55";
        bs[j].addEventListener("click", function (ev) {
          ev.preventDefault();
          alert(label);
        });
      }
    }
    if (!c.open.abstracts) closeAll('[data-scholarvault-action="submit"]', "Abstract submission is closed for " + (c.short || c.name) + ".");
    if (!c.open.registration) closeAll('[data-scholarvault-action="register"]', "Registration is closed for " + (c.short || c.name) + ".");
  }

  fetch(origin + "/api/public/conference/" + encodeURIComponent(slug), { headers: { Accept: "application/json" } })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (c) {
      if (!c) return;
      window.ScholarVaultConference = c;
      var go = function () {
        if (c.announcement) banner(c.announcement);
        fill(c);
        document.dispatchEvent(new CustomEvent("scholarvault:conference", { detail: c }));
      };
      document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go) : go();
    })
    .catch(function () {});
})();

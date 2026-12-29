(function () {
  var STORAGE = "cohortflow_order";
  var state = { answers: null, preview: null, order: null };

  function $(id) { return document.getElementById(id); }
  function show(id) {
    document.querySelectorAll(".screen").forEach(function (el) { el.classList.remove("active"); });
    $(id).classList.add("active");
  }
  function setError(id, message) {
    var el = $(id);
    if (!message) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = message;
  }
  function fillList(el, items, tag) {
    el.replaceChildren();
    (items || []).forEach(function (item) {
      var li = document.createElement(tag || "li");
      li.textContent = item;
      el.appendChild(li);
    });
  }
  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || "");
        resolve(result.indexOf(",") >= 0 ? result.slice(result.indexOf(",") + 1) : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  async function collectAnswers() {
    var file = $("pdf").files[0];
    if (!file) throw new Error("Upload a PDF of the paper.");
    if (file.size > 8 * 1024 * 1024) throw new Error("PDFs must be 8 MB or smaller.");
    return {
      pdfBase64: await readFileAsBase64(file),
      filename: file.name,
      audience: $("audience").value,
      duration: $("duration").value,
      email: $("email").value,
      rightsConfirmed: $("rights").checked,
    };
  }
  function renderPreview(data) {
    var p = data.preview;
    $("preview-meta").textContent = p.durationLabel + " · " + p.audience + " · " + data.pageCount + (data.pageCount === 1 ? " page" : " pages");
    $("preview-citation").textContent = p.citation;
    fillList($("preview-outcomes"), p.outcomes, "li");
    fillList($("preview-agenda"), (p.agenda || []).map(function (b) { return b.minutes + " min · " + b.title; }), "li");
    var box = $("preview-module");
    box.replaceChildren();
    var h = document.createElement("p");
    h.textContent = p.sampleModule.title;
    box.appendChild(h);
    var ul = document.createElement("ul");
    fillList(ul, p.sampleModule.takeaways, "li");
    box.appendChild(ul);
    $("preview-remaining").textContent = p.remainingModules
      ? p.remainingModules + " further modules are in the paid pack."
      : "";
  }
  function renderPack(pack) {
    $("pack-title").textContent = pack.title;
    $("pack-meta").textContent = pack.durationLabel + " · " + pack.audience;
    var body = $("pack-body");
    body.replaceChildren();
    function card(title, contentNode) {
      var article = document.createElement("article");
      article.className = "card";
      var h = document.createElement("h2");
      h.textContent = title;
      article.appendChild(h);
      article.appendChild(contentNode);
      body.appendChild(article);
    }
    var cite = document.createElement("p");
    cite.textContent = pack.citation;
    card("Source", cite);
    var sum = document.createElement("p");
    sum.textContent = pack.summary;
    card("Summary", sum);
    var ol = document.createElement("ol");
    fillList(ol, pack.outcomes, "li");
    card("Learning outcomes", ol);
    var agenda = document.createElement("ul");
    fillList(agenda, (pack.agenda || []).map(function (b) { return b.minutes + " min · " + b.title; }), "li");
    card("Agenda", agenda);
    (pack.modules || []).forEach(function (mod) {
      var wrap = document.createElement("div");
      var t = document.createElement("p");
      t.textContent = mod.title + " (" + mod.minutes + " min)";
      wrap.appendChild(t);
      var takes = document.createElement("ul");
      fillList(takes, mod.takeaways, "li");
      wrap.appendChild(takes);
      var exLabel = document.createElement("p");
      var exStrong = document.createElement("strong");
      exStrong.textContent = "Exercise";
      exLabel.appendChild(exStrong);
      wrap.appendChild(exLabel);
      var ex = document.createElement("p");
      ex.textContent = mod.exercise.prompt;
      wrap.appendChild(ex);
      var slidesLabel = document.createElement("p");
      var slStrong = document.createElement("strong");
      slStrong.textContent = "Slide outline";
      slidesLabel.appendChild(slStrong);
      wrap.appendChild(slidesLabel);
      (mod.slides || []).forEach(function (slide) {
        var sh = document.createElement("p");
        sh.textContent = slide.heading;
        wrap.appendChild(sh);
        var sb = document.createElement("ul");
        fillList(sb, slide.bullets, "li");
        wrap.appendChild(sb);
      });
      if (mod.exercise && mod.exercise.debrief) {
        var deb = document.createElement("p");
        deb.textContent = "Debrief: " + mod.exercise.debrief;
        wrap.appendChild(deb);
      }
      card("Module " + mod.n, wrap);
    });
    if (pack.facilitatorNotes) {
      var notes = document.createElement("p");
      notes.textContent = pack.facilitatorNotes;
      card("Facilitator notes", notes);
    }
  }

  $("btn-start").onclick = function () { show("screen-form"); };
  $("btn-back").onclick = function () { show("screen-home"); };
  $("btn-edit").onclick = function () { show("screen-form"); };

  $("pack-form").onsubmit = async function (ev) {
    ev.preventDefault();
    setError("form-error", "");
    try {
      var answers = await collectAnswers();
      var res = await fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answers }),
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not read that PDF.");
      state.answers = answers;
      state.preview = data;
      renderPreview(data);
      show("screen-preview");
    } catch (err) {
      setError("form-error", err.message || "Could not build a preview.");
    }
  };

  $("btn-checkout").onclick = async function () {
    setError("checkout-error", "");
    try {
      var res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: state.answers }),
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.message || "Checkout is not available.");
      state.order = { orderId: data.orderId, accessToken: data.accessToken };
      localStorage.setItem(STORAGE, JSON.stringify(state.order));
      window.location.href = data.checkoutUrl;
    } catch (err) {
      setError("checkout-error", err.message);
    }
  };

  async function loadPaidPack() {
    var saved = state.order || JSON.parse(localStorage.getItem(STORAGE) || "null");
    var params = new URLSearchParams(location.search);
    if (params.get("orderId") && params.get("sig")) {
      var signed = await fetch("/api/download/pack?" + params.toString());
      var signedBody = await signed.json();
      if (!signed.ok) throw Object.assign(new Error(signedBody.message || "Download failed."), { retry: signedBody.retry });
      renderPack(signedBody.pack);
      show("screen-pack");
      $("btn-download").onclick = function () {
        window.location.href = "/api/download?" + params.toString();
      };
      return;
    }
    if (!saved) return;
    state.order = saved;
    var statusRes = await fetch("/api/order-status?orderId=" + encodeURIComponent(saved.orderId), {
      headers: { Authorization: "Bearer " + saved.accessToken },
    });
    if (!statusRes.ok) return;
    var status = await statusRes.json();
    if (status.status !== "paid") {
      show("screen-status");
      $("status-message").textContent = "Payment is not confirmed yet.";
      $("btn-status-retry").hidden = false;
      return;
    }
    var packRes = await fetch("/api/pack", { headers: { Authorization: "Bearer " + saved.accessToken } });
    var packBody = await packRes.json();
    if (!packRes.ok) {
      show("screen-pack");
      setError("pack-error", packBody.message || "Generation failed.");
      $("btn-retry-gen").hidden = !packBody.retry;
      return;
    }
    setError("pack-error", "");
    $("btn-retry-gen").hidden = true;
    renderPack(packBody.pack);
    show("screen-pack");
    $("btn-download").onclick = async function () {
      var pdf = await fetch("/api/pack.pdf", { headers: { Authorization: "Bearer " + saved.accessToken } });
      if (!pdf.ok) {
        var err = await pdf.json().catch(function () { return {}; });
        setError("pack-error", err.message || "Download failed.");
        $("btn-retry-gen").hidden = false;
        return;
      }
      var blob = await pdf.blob();
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "cohortflow-workshop.pdf";
      a.click();
    };
  }

  $("btn-status-retry").onclick = function () { loadPaidPack().catch(function (err) { $("status-message").textContent = err.message; }); };
  $("btn-retry-gen").onclick = async function () {
    var saved = state.order;
    if (!saved) return;
    var res = await fetch("/api/retry-generation", {
      method: "POST",
      headers: { Authorization: "Bearer " + saved.accessToken },
    });
    var data = await res.json();
    if (!res.ok) { setError("pack-error", data.message || "Retry failed."); return; }
    setError("pack-error", "");
    $("btn-retry-gen").hidden = true;
    renderPack(data.pack);
  };
  $("btn-print").onclick = function () { window.print(); };

  document.querySelectorAll("[data-legal]").forEach(function (btn) {
    btn.onclick = function () { $("legal").showModal(); };
  });
  $("legal-close").onclick = function () { $("legal").close(); };

  if (location.pathname === "/success.html" || new URLSearchParams(location.search).get("orderId")) {
    show("screen-status");
    loadPaidPack().catch(function (err) {
      $("status-message").textContent = err.message;
      $("btn-status-retry").hidden = false;
      if (err.retry) $("btn-retry-gen").hidden = false;
    });
  }
})();

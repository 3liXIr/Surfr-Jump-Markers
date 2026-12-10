(function () {
  "use strict";

  var buttons = {
    setup: document.getElementById("setup"),
    add: document.getElementById("run"),
    remove: document.getElementById("delete")
  };
  var status = document.getElementById("status");

  if (!window.__adobe_cep__) {
    setStatus("Browser preview only. Premiere actions require the CEP panel.");
  }

  function setStatus(message) {
    status.textContent = message;
  }

  function runScript(button, fileName, label) {
    var cep = window.__adobe_cep__;
    if (!cep || !cep.evalScript || !cep.getSystemPath) {
      setStatus("Cannot connect to Premiere. Make sure this panel is open in Premiere Pro.");
      return;
    }

    Object.keys(buttons).forEach(function (key) { buttons[key].disabled = true; });
    setStatus(label + " in progress…");

    var extensionRoot = cep.getSystemPath("extension");
    var jsxPath = extensionRoot + "/jsx/" + fileName;
    var code = "(function(){" +
      "$.global.SurfrPanelMode=true;$.global.SurfrPanelResult='';" +
      "$.global.SurfrPanelScriptsFolder=" + JSON.stringify(extensionRoot + "/jsx") + ";" +
      "try{$.evalFile(new File(" + JSON.stringify(jsxPath) + "));}" +
      "catch(e){$.global.SurfrPanelResult='Error: '+e.toString();}" +
      "$.global.SurfrPanelMode=false;" +
      "return $.global.SurfrPanelResult||'Done.';" +
      "})()";

    cep.evalScript(code, function (result) {
      Object.keys(buttons).forEach(function (key) { buttons[key].disabled = false; });
      if (result === "EvalScript error.") setStatus("Premiere could not run this action.");
      else setStatus(result || label + " finished.");
    });
  }

  buttons.setup.addEventListener("click", function () {
    runScript(buttons.setup, "First setup.jsx", "Project setup");
  });
  buttons.add.addEventListener("click", function () {
    runScript(buttons.add, "Add Markers.jsx", "Synchronizing markers");
  });
  buttons.remove.addEventListener("click", function () {
    runScript(buttons.remove, "Delete markers.jsx", "Deleting markers");
  });

  var hotkeys = [
    { keyCode: 49, ctrlKey: true, altKey: true },
    { keyCode: 50, ctrlKey: true, altKey: true },
    { keyCode: 51, ctrlKey: true, altKey: true }
  ];
  try {
    if (window.__adobe_cep__ && window.__adobe_cep__.registerKeyEventsInterest) {
      window.__adobe_cep__.registerKeyEventsInterest(JSON.stringify(hotkeys));
    }
  } catch (ignore) {}

  document.addEventListener("keydown", function (event) {
    if (!event.ctrlKey || !event.altKey || event.shiftKey || event.repeat) return;
    var target = event.target;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

    var action = null;
    if (event.keyCode === 49) action = "setup";
    else if (event.keyCode === 50) action = "add";
    else if (event.keyCode === 51) action = "remove";
    if (!action) return;

    event.preventDefault();
    event.stopPropagation();
    if (action === "setup") runScript(buttons.setup, "First setup.jsx", "Project setup");
    else if (action === "add") runScript(buttons.add, "Add Markers.jsx", "Synchronizing markers");
    else runScript(buttons.remove, "Delete markers.jsx", "Deleting markers");
  }, true);
}());

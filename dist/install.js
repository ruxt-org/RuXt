// Old links to the dashboard's install page: the installed RuXt app is now the Control Center,
// served by the helper on its own address. Send people to its install page.
(async () => {
  let port = 54321;
  try {
    const version = await (await fetch("/api/version", { cache: "no-store" })).json();
    if (Number.isInteger(Number(version.helperPort)) && Number(version.helperPort) > 0) port = Number(version.helperPort);
  } catch (_) {}
  const target = `http://127.0.0.1:${port}/install.html`;
  document.getElementById("msg").innerHTML = `Opening the RuXt Control Center install page… <a href="${target}">Open it</a>`;
  location.replace(target);
})();

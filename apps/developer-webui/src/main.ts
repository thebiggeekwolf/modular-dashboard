import "./style.css";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("Missing #app root element");

root.innerHTML = `
  <main class="page">
    <header class="nav"><a class="wordmark" href="/">MODULAR <span>DASHBOARD</span></a><span class="tag">DEVELOPER HUB / PREVIEW</span></header>
    <section class="hero"><p class="eyebrow">OPEN SOURCE · OFFLINE-FIRST</p><h1>Build small tools.<br><em>Make them yours.</em></h1><p class="intro">A modular dashboard designed around portable mini-apps, explicit permissions and a host that remains useful offline.</p><a class="link" href="https://github.com/">Project repository <span aria-hidden="true">↗</span></a></section>
    <section class="cards" aria-label="Developer resources">
      <article class="card"><p class="number">01 / SPECIFICATION</p><h2>Module format</h2><p>Each module will ship as a package with a manifest, entry point, declared permissions and a versioned API contract.</p><span class="state">DRAFT IN PROGRESS</span></article>
      <article class="card"><p class="number">02 / SECURITY</p><h2>Least privilege</h2><p>Modules are untrusted by default. Package validation and isolated runtime boundaries are required before installation is enabled.</p><span class="state">DESIGN PHASE</span></article>
      <article class="card"><p class="number">03 / LOCAL WORKFLOW</p><h2>Develop locally</h2><p>The planned workflow will support validating a module ZIP and sending it to a device over a temporary authenticated local connection.</p><span class="state">NOT IMPLEMENTED</span></article>
    </section>
    <footer><span>MODULAR DASHBOARD · v0.1.0</span><span>This portal is informational only. It does not upload, install or execute modules.</span></footer>
  </main>
`;

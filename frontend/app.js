const API = "/api";

let currentState = null;
let totalsCache = [];          // remembers resource totals while the user edits counts

const $ = id => document.getElementById(id);

// ---------------- BACKEND COMMUNICATION ----------------

function setBackendStatus(online) {
    $("backendStatus").textContent =
        online ? "Backend connected" : "Backend unreachable";
    $("backendDot").style.background = online ? "#22c55e" : "#ef4444";
}

async function api(endpoint, body = null) {
    const options = {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" }
    };
    if (body) options.body = JSON.stringify(body);

    let response;
    try {
        response = await fetch(`${API}/${endpoint}`, options);
    } catch {
        setBackendStatus(false);
        throw new Error("Cannot reach the server. It may be waking up — try again in a minute.");
    }

    let data;
    try {
        data = await response.json();
    } catch {
        setBackendStatus(false);
        throw new Error(`Server error (${response.status}). Check the Render logs.`);
    }

    setBackendStatus(true);
    if (!response.ok) throw new Error(data.error || "API request failed.");
    return data;
}

function notify(message) {
    $("resultContainer").textContent = message;
}

function handleError(error) {
    notify("ERROR: " + error.message);
}

// ---------------- HELPERS ----------------

function validCount(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

function isLive() {
    return Boolean(currentState && currentState.initialized);
}

// Live state is only shown in the setup tables when it matches the typed counts
function liveStateForInputs() {
    if (!isLive()) return null;
    if (currentState.processCount !== validCount($("processInput").value)) return null;
    if (currentState.resourceCount !== validCount($("resourceInput").value)) return null;
    return currentState;
}

function readTotals() {
    return [...document.querySelectorAll(".resource-total")]
        .map(input => Number(input.value));
}

function describeRow(row) {
    const parts = row
        .map((value, j) => (value > 0 ? `R${j} × ${value}` : null))
        .filter(Boolean);
    return parts.length ? parts.join(", ") : "—";
}

function processStatus(state, i) {
    if (state.deadlocked.includes(i)) return "DEADLOCKED";
    return state.processes[i].status;
}

// ---------------- SETUP TABLES (below the configuration inputs) ----------------

function renderProcessTable() {
    const box = $("processTable");
    const count = validCount($("processInput").value);

    if (!count) {
        box.innerHTML = `<p class="empty-note">Enter between 1 and 10 processes.</p>`;
        return;
    }

    const live = liveStateForInputs();

    let html = `<div class="table-scroll"><table class="matrix-table">
        <thead><tr><th>Process</th><th>Status</th><th>Holding</th><th>Waiting for</th></tr></thead><tbody>`;

    for (let i = 0; i < count; i++) {
        let status = "NOT STARTED";
        let holding = "—";
        let waiting = "—";

        if (live) {
            status = processStatus(live, i);
            holding = describeRow(live.allocation[i]);
            waiting = describeRow(live.request[i]);
        }

        const badge = status.toLowerCase().replace(" ", "-");

        html += `<tr>
            <th>P${i}</th>
            <td><span class="badge status-${badge}">${status}</span></td>
            <td>${holding}</td>
            <td>${waiting}</td>
        </tr>`;
    }

    box.innerHTML = html + "</tbody></table></div>";
}

function renderResourceTable(totalsOverride = null) {
    const box = $("resourceTable");

    // Remember what the user already typed before rebuilding
    readTotals().forEach((value, j) => { totalsCache[j] = value; });
    if (totalsOverride) {
        totalsOverride.forEach((value, j) => { totalsCache[j] = value; });
    }

    const count = validCount($("resourceInput").value);

    if (!count) {
        box.innerHTML = `<p class="empty-note">Enter between 1 and 10 resource types.</p>`;
        return;
    }

    const live = liveStateForInputs();

    let html = `<div class="table-scroll"><table class="matrix-table">
        <thead><tr><th>Resource</th><th>Total instances</th><th>Free now</th><th>In use</th></tr></thead><tbody>`;

    for (let j = 0; j < count; j++) {
        const total = totalsCache[j] ?? 1;
        const free = live ? live.available[j] : "—";
        const inUse = live ? live.total[j] - live.available[j] : "—";

        html += `<tr>
            <th>R${j}</th>
            <td><input type="number" class="resource-total table-input"
                       min="0" max="1000000" value="${total}"></td>
            <td>${free}</td>
            <td>${inUse}</td>
        </tr>`;
    }

    box.innerHTML = html + "</tbody></table></div>";
}

// ---------------- TABLES BELOW ALLOCATE / REQUEST ----------------

function cellClass(i, j, selP, selR, changed, kind) {
    const classes = [];
    if (i === selP && j === selR) classes.push("cell-selected");
    else if (i === selP) classes.push("row-selected");
    else if (j === selR) classes.push("col-selected");

    if (changed && changed.type === kind && changed.pid === i && changed.rid === j) {
        classes.push("cell-changed");
    }
    return classes.join(" ");
}

function headerRow(state, selR) {
    let html = "<tr><th>Process</th>";
    for (let j = 0; j < state.resourceCount; j++) {
        html += `<th class="${j === selR ? "col-selected" : ""}">R${j}</th>`;
    }
    return html + "</tr>";
}

function operationMatrix(title, hint, rows, state, selP, selR, changed, kind) {
    let html = `<div>
        <h3 class="table-title">${title}</h3>
        <p class="table-hint">${hint}</p>
        <div class="table-scroll"><table class="matrix-table">
        <thead>${headerRow(state, selR)}</thead><tbody>`;

    rows.forEach((row, i) => {
        const terminated = state.processes[i].status !== "ACTIVE";
        html += `<tr class="${terminated ? "row-terminated" : ""}">
            <th class="${i === selP ? "row-selected" : ""}">P${i}</th>`;

        row.forEach((value, j) => {
            html += `<td class="${cellClass(i, j, selP, selR, changed, kind)}">${value}</td>`;
        });

        html += "</tr>";
    });

    return html + "</tbody></table></div></div>";
}

function availableTable(state, selR) {
    let html = `<h3 class="table-title">Free instances right now</h3>
        <div class="table-scroll"><table class="matrix-table">
        <thead><tr><th>Resource</th>`;

    state.available.forEach((_, j) => {
        html += `<th class="${j === selR ? "col-selected" : ""}">R${j}</th>`;
    });

    html += `</tr></thead><tbody><tr><th>Free</th>`;

    state.available.forEach((value, j) => {
        html += `<td class="${j === selR ? "cell-selected" : ""}">${value} / ${state.total[j]}</td>`;
    });

    return html + "</tr></tbody></table></div>";
}

function renderOperationTables(changed = null) {
    const box = $("operationTables");

    if (!isLive()) {
        box.innerHTML = `<p class="empty-note">Initialize the system to see the allocation and request tables.</p>`;
        return;
    }

    const state = currentState;
    const selP = Number($("processSelect").value);
    const selR = Number($("resourceSelect").value);

    box.innerHTML =
        availableTable(state, selR) +
        `<div class="table-pair">` +
            operationMatrix("Allocation — what each process holds",
                "Changes when you click Allocate.",
                state.allocation, state, selP, selR, changed, "allocate") +
            operationMatrix("Request — what each process is waiting for",
                "Changes when you click Request.",
                state.request, state, selP, selR, changed, "request") +
        `</div>`;
}

// ---------------- DASHBOARD ----------------

function generateOptions(id, count, prefix) {
    const select = $(id);
    select.innerHTML = "";

    for (let i = 0; i < count; i++) {
        const option = document.createElement("option");
        option.value = i;
        option.textContent = `${prefix}${i}`;
        select.appendChild(option);
    }
}

function renderDashboard(state, changed = null) {
    if (!state || !state.initialized) return;

    currentState = state;

    $("processCount").textContent = state.processCount;
    $("resourceCount").textContent = state.resourceCount;
    $("activeCount").textContent =
        state.processes.filter(p => p.status === "ACTIVE").length;

    const deadlock = state.deadlocked.length > 0;
    $("deadlockStatus").textContent = deadlock ? "DEADLOCK" : "SAFE";
    $("deadlockStatus").style.color = deadlock ? "#ef4444" : "#22c55e";

    renderProcessTable();
    renderResourceTable();
    renderOperationTables(changed);
    renderEvents(state.events);
    drawGraph("currentGraph", state);
}

function renderEvents(events) {
    const container = $("eventLog");
    const list = events || [];
    container.innerHTML = "";

    if (!list.length) {
        container.textContent = "No events recorded.";
        return;
    }

    [...list].reverse().forEach((event, index) => {
        const item = document.createElement("div");
        item.className = "event-item";

        const number = document.createElement("span");
        number.textContent = `#${list.length - index}`;

        const message = document.createElement("span");
        message.textContent = event;

        item.append(number, message);
        container.appendChild(item);
    });
}

function resetComparison() {
    $("beforeGraph").textContent = "Waiting for detection...";
    $("afterGraph").textContent = "Waiting for recovery...";
}

// ---------------- GRAPH AS A STATIC IMAGE ----------------

const GRAPH_STYLE = [
    {
        selector: "node",
        style: {
            "label": "data(label)",
            "text-wrap": "wrap",
            "text-valign": "center",
            "text-halign": "center",
            "font-family": "Segoe UI, Arial, sans-serif",
            "font-size": 13,
            "color": "#ffffff",
            "background-color": "#334155"
        }
    },
    {
        selector: 'node[type="process"]',
        style: {
            "shape": "round-rectangle",
            "background-color": "#2563eb",
            "width": 90,
            "height": 52,
            "font-weight": "bold"
        }
    },
    {
        selector: 'node[type="resource"]',
        style: {
            "shape": "ellipse",
            "background-color": "#a16207",
            "width": 112,
            "height": 112,
            "font-size": 12
        }
    },
    {
        selector: "node[?deadlocked]",
        style: {
            "background-color": "#dc2626",
            "border-width": 4,
            "border-color": "#fca5a5"
        }
    },
    {
        selector: 'node[status = "TERMINATED"]',
        style: {
            "background-color": "#475569",
            "color": "#cbd5e1"
        }
    },
    {
        selector: "edge",
        style: {
            "width": 2.5,
            "curve-style": "bezier",
            "target-arrow-shape": "triangle",
            "arrow-scale": 1.3,
            "label": "data(label)",
            "font-family": "Segoe UI, Arial, sans-serif",
            "font-size": 11,
            "color": "#e2e8f0",
            "text-background-color": "#0b1220",
            "text-background-opacity": 1,
            "text-background-padding": 3
        }
    },
    {
        selector: 'edge[type="request"]',
        style: {
            "line-color": "#ef4444",
            "target-arrow-color": "#ef4444",
            "line-style": "dashed",
            // Put request labels near the resource so they don't overlap where lines cross
            "label": "",
            "target-label": "data(label)",
            "target-text-offset": 95
        }
    },
    {
        selector: 'edge[type="allocation"]',
        style: {
            "line-color": "#22c55e",
            "target-arrow-color": "#22c55e"
        }
    }
];

// Fixed layout: processes in a column on the left, resources on the right.
// Every graph uses the same positions, so Before and After line up.
function buildGraphElements(state) {
    const elements = [];
    const pSpacing = 95;
    const rSpacing = 135;

    for (let i = 0; i < state.processCount; i++) {
        const terminated = state.processes[i].status === "TERMINATED";
        elements.push({
            data: {
                id: `P${i}`,
                label: terminated ? `P${i}\n(terminated)` : `P${i}`,
                type: "process",
                deadlocked: state.deadlocked.includes(i),
                status: state.processes[i].status
            },
            position: { x: 0, y: (i - (state.processCount - 1) / 2) * pSpacing }
        });
    }

    for (let j = 0; j < state.resourceCount; j++) {
        elements.push({
            data: {
                id: `R${j}`,
                label: `R${j}\nTotal: ${state.total[j]}\nFree: ${state.available[j]}`,
                type: "resource"
            },
            position: { x: 430, y: (j - (state.resourceCount - 1) / 2) * rSpacing }
        });
    }

    for (let i = 0; i < state.processCount; i++) {
        for (let j = 0; j < state.resourceCount; j++) {
            const allocated = state.allocation[i][j];
            const requested = state.request[i][j];

            if (allocated > 0) {
                elements.push({
                    data: {
                        id: `A${i}_${j}`, source: `R${j}`, target: `P${i}`,
                        label: `Allocated: ${allocated}`, type: "allocation"
                    }
                });
            }

            if (requested > 0) {
                elements.push({
                    data: {
                        id: `Q${i}_${j}`, source: `P${i}`, target: `R${j}`,
                        label: `Requested: ${requested}`, type: "request"
                    }
                });
            }
        }
    }

    return elements;
}

// Cytoscape draws into a hidden box; we export a PNG and show only the image.
let renderHost = null;

function getRenderHost() {
    if (!renderHost) {
        renderHost = document.createElement("div");
        renderHost.style.cssText =
            "position:absolute; left:-10000px; top:0; width:900px; height:600px;";
        document.body.appendChild(renderHost);
    }
    return renderHost;
}

function drawGraph(containerId, state) {
    const container = $(containerId);
    if (!state || !state.initialized) return;

    if (typeof cytoscape === "undefined") {
        container.textContent = "Graph library unavailable. Check your internet connection.";
        return;
    }

    const cy = cytoscape({
        container: getRenderHost(),
        elements: buildGraphElements(state),
        style: GRAPH_STYLE,
        layout: { name: "preset" },
        userZoomingEnabled: false,
        userPanningEnabled: false,
        boxSelectionEnabled: false,
        autoungrabify: true
    });

    const image = cy.png({ full: true, scale: 2, bg: "#0b1220", output: "base64uri" });
    cy.destroy();

    container.innerHTML = "";

    const img = document.createElement("img");
    img.src = image;
    img.alt = "Resource allocation graph";
    img.className = "graph-img";

    const link = document.createElement("a");
    link.href = image;
    link.download = `${containerId}.png`;
    link.className = "download-link";
    link.textContent = "⤓ Download image";

    container.append(img, link);
}

// ---------------- ACTIONS ----------------

async function initializeSystem() {
    try {
        const processes = validCount($("processInput").value);
        const resources = validCount($("resourceInput").value);
        const totals = readTotals();

        if (!processes || !resources ||
            totals.length !== resources ||
            totals.some(x => !Number.isInteger(x) || x < 0 || x > 1000000)) {
            throw new Error("Enter valid process and resource configuration.");
        }

        const state = await api("initialize", {
            processCount: processes,
            resourceCount: resources,
            total: totals
        });

        generateOptions("processSelect", processes, "P");
        generateOptions("resourceSelect", resources, "R");

        renderDashboard(state);
        resetComparison();
        notify("System initialized successfully!");

    } catch (error) {
        handleError(error);
    }
}

async function performOperation(endpoint) {
    try {
        if (!isLive()) throw new Error("Initialize the system first.");

        const data = {
            pid: Number($("processSelect").value),
            rid: Number($("resourceSelect").value),
            count: Number($("instanceInput").value)
        };

        if (!Number.isInteger(data.count) || data.count < 1) {
            throw new Error("Enter a positive integer instance count.");
        }

        const result = await api(endpoint, data);

        renderDashboard(result, { type: endpoint, pid: data.pid, rid: data.rid });
        resetComparison();

        notify(endpoint === "allocate"
            ? `Allocated ${data.count} instance(s) of R${data.rid} to P${data.pid}.`
            : `P${data.pid} is now waiting for ${data.count} instance(s) of R${data.rid}.`);

    } catch (error) {
        handleError(error);
    }
}

async function detectDeadlock() {
    try {
        const result = await api("detect", {});

        renderDashboard(result);
        drawGraph("beforeGraph", result.beforeGraph);
        $("afterGraph").textContent = "Waiting for recovery...";

        notify(result.message);

    } catch (error) {
        handleError(error);
    }
}

async function recoverSystem() {
    try {
        const result = await api("recover", {});

        renderDashboard(result);
        drawGraph("beforeGraph", result.beforeGraph);
        drawGraph("afterGraph", result.afterGraph);

        notify(result.message);

    } catch (error) {
        handleError(error);
    }
}

// Restore the dashboard if the backend already holds a system (e.g. after a page refresh)
async function loadExistingState() {
    try {
        const state = await api("state");

        if (state.initialized) {
            $("processInput").value = state.processCount;
            $("resourceInput").value = state.resourceCount;
            renderResourceTable(state.total);

            generateOptions("processSelect", state.processCount, "P");
            generateOptions("resourceSelect", state.resourceCount, "R");

            renderDashboard(state);
        }
    } catch (error) {
        handleError(error);
    }
}

// ---------------- EVENT LISTENERS ----------------

$("processInput").addEventListener("input", renderProcessTable);
$("resourceInput").addEventListener("input", () => {
    renderResourceTable();
    renderProcessTable();
});
$("processSelect").addEventListener("change", () => renderOperationTables());
$("resourceSelect").addEventListener("change", () => renderOperationTables());

$("initializeBtn").addEventListener("click", initializeSystem);
$("allocateBtn").addEventListener("click", () => performOperation("allocate"));
$("requestBtn").addEventListener("click", () => performOperation("request"));
$("detectBtn").addEventListener("click", detectDeadlock);
$("recoverBtn").addEventListener("click", recoverSystem);

renderProcessTable();
renderResourceTable();
loadExistingState();
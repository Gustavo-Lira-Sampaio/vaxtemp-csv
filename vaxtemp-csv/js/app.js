// app.js
// Controlador da Interface do VaxTemp CSV (conecta HTML aos módulos GxP)

import * as storage from './storage.js';
import * as audit from './audit.js';
import { login, logout, startInactivityMonitor } from './auth.js';
import {
  CHAMBERS,
  getTemperatureRecords,
  registerTemperature,
  correctTemperature
} from './temperature.js';
import { getDeviations, closeDeviation } from './deviations.js';

// Inicializa banco local se storage.js exportar initStorage
if (typeof storage.initStorage === 'function') {
  storage.initStorage();
}

// Elementos da Tela
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const loginFeedback = document.getElementById('login-feedback');
const globalFeedback = document.getElementById('global-feedback');

const headerUserName = document.getElementById('header-user-name');
const headerUserRole = document.getElementById('header-user-role');
const btnLogout = document.getElementById('btn-logout');

const tempForm = document.getElementById('temp-form');
const tempChamberSelect = document.getElementById('temp-chamber');
const tempTableBody = document.getElementById('temp-table-body');
const devTableBody = document.getElementById('dev-table-body');
const auditTableBody = document.getElementById('audit-table-body');

const modalCorrect = document.getElementById('modal-correct');
const correctForm = document.getElementById('correct-form');
const correctFeedback = document.getElementById('correct-feedback');

const modalDeviation = document.getElementById('modal-deviation');
const deviationForm = document.getElementById('deviation-form');
const devFeedback = document.getElementById('dev-feedback');

// Utilitários
function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&')
    .replaceAll('<', '<')
    .replaceAll('>', '>')
    .replaceAll('"', '"');
}

function formatDateTime(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  return Number.isNaN(d.getTime()) ? isoString : d.toLocaleString('pt-BR');
}

function showAlert(el, message, type = 'error') {
  el.textContent = message;
  el.className = `alert alert-${type}`;
}

function hideAlert(el) {
  el.textContent = '';
  el.className = 'alert hidden';
}

function fetchAuditLogs() {
  if (typeof audit.getAuditLogs === 'function') return audit.getAuditLogs();
  if (typeof audit.getAuditTrail === 'function') return audit.getAuditTrail();
  if (typeof audit.getLogs === 'function') return audit.getLogs();
  const raw =
    storage.getData('AUDIT') ||
    storage.getData('AUDIT_LOGS') ||
    storage.getData('AUDIT_TRAIL') ||
    [];
  return Array.isArray(raw) ? [...raw].reverse() : [];
}

// Popula lista de câmaras frias
CHAMBERS.forEach(chamber => {
  const opt = document.createElement('option');
  opt.value = chamber;
  opt.textContent = chamber;
  tempChamberSelect.appendChild(opt);
});

// Controle de Tela (Login vs Painel)
function renderAppState() {
  const session = storage.getSession();

  if (!session) {
    appScreen.classList.add('hidden');
    loginScreen.classList.remove('hidden');
    return;
  }

  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');

  headerUserName.textContent = session.name;
  headerUserRole.textContent = session.role;

  startInactivityMonitor(() => {
    renderAppState();
    showAlert(loginFeedback, 'Sessão encerrada automaticamente por inatividade (URS-09).', 'warn');
  });

  renderAllTables();
}

// Renderiza KPIs, Temperaturas, Desvios e Audit Trail
function renderAllTables() {
  const session = storage.getSession();
  const isAdmin = session?.role === 'ADMIN';

  const temps = getTemperatureRecords();
  const devs = getDeviations();
  const logs = fetchAuditLogs();

  // KPIs
  document.getElementById('kpi-total').textContent = temps.length;
  document.getElementById('kpi-ok').textContent = temps.filter(t => t.status === 'CONFORME').length;
  document.getElementById('kpi-excursions').textContent = temps.filter(t => t.status === 'EXCURSAO').length;
  document.getElementById('kpi-open-dev').textContent = devs.filter(d => d.status === 'ABERTO').length;

  // Tabela de Temperaturas
  if (temps.length === 0) {
    tempTableBody.innerHTML = '<tr><td colspan="8">Nenhuma leitura registrada ainda.</td></tr>';
  } else {
    tempTableBody.innerHTML = temps.map(rec => {
      const badgeClass = rec.status === 'CONFORME' ? 'badge-ok' : 'badge-danger';
      const correctionHtml = rec.corrected
        ? `<span class="correction-note">Corrigido de ${Number(rec.originalValue).toFixed(1)}°C por ${escapeHtml(rec.lastCorrectedBy)} — Motivo: ${escapeHtml(rec.correctionReason)}</span>`
        : '';

      const actionBtn = isAdmin
        ? `<button class="btn btn-outline btn-sm btn-correct-temp" data-id="${escapeHtml(rec.id)}">Corrigir</button>`
        : `<span class="info-text">Somente ADMIN</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(rec.id)}</strong></td>
          <td>${formatDateTime(rec.timestamp)}</td>
          <td>${escapeHtml(rec.chamber)}</td>
          <td><strong>${Number(rec.value).toFixed(1)}°C</strong></td>
          <td><span class="badge ${badgeClass}">${escapeHtml(rec.status)}</span></td>
          <td>${escapeHtml(rec.recordedBy)}</td>
          <td>${escapeHtml(rec.notes || '-')}${correctionHtml}</td>
          <td>${actionBtn}</td>
        </tr>
      `;
    }).join('');
  }

  // Tabela de Desvios
  if (devs.length === 0) {
    devTableBody.innerHTML = '<tr><td colspan="6">Nenhum desvio registrado. Excursões (<2°C ou >8°C) abrem desvios automaticamente.</td></tr>';
  } else {
    devTableBody.innerHTML = devs.map(dev => {
      const isOpen = dev.status === 'ABERTO';
      const badgeClass = isOpen ? 'badge-warn' : 'badge-ok';
      const detailsHtml = isOpen
        ? `<span class="info-text">${escapeHtml(dev.description)}</span>`
        : `<div><strong>Causa Raiz:</strong> ${escapeHtml(dev.rootCause)}</div>
           <div><strong>CAPA:</strong> ${escapeHtml(dev.capaAction)}</div>
           <div class="info-text">Encerrado por ${escapeHtml(dev.closedBy)} em ${formatDateTime(dev.closedAt)}</div>`;

      let actionHtml = '<span class="info-text">Concluído</span>';
      if (isOpen) {
        actionHtml = isAdmin
          ? `<button class="btn btn-primary btn-sm btn-close-dev" data-id="${escapeHtml(dev.id)}">Encerrar CAPA</button>`
          : '<span class="info-text">Aguardando QA/ADMIN</span>';
      }

      return `
        <tr>
          <td><strong>${escapeHtml(dev.id)}</strong></td>
          <td>${formatDateTime(dev.openedAt)}</td>
          <td>${escapeHtml(dev.chamber)}<br><strong>${Number(dev.recordedTemp).toFixed(1)}°C</strong></td>
          <td><span class="badge ${badgeClass}">${escapeHtml(dev.status)}</span></td>
          <td>${detailsHtml}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    }).join('');
  }

  // Tabela de Audit Trail
  if (logs.length === 0) {
    auditTableBody.innerHTML = '<tr><td colspan="7">Nenhum evento registrado na trilha de auditoria.</td></tr>';
  } else {
    auditTableBody.innerHTML = logs.map(log => `
      <tr>
        <td>${escapeHtml(log.timestampBR || formatDateTime(log.timestampISO || log.timestamp || log.date))}</td>
        <td><strong>${escapeHtml(log.user || log.username || '-')}</strong></td>
        <td><code>${escapeHtml(log.action || '-')}</code></td>
        <td>${escapeHtml(log.target || log.entity || '-')}</td>
        <td>${escapeHtml(log.oldValue ?? '-')}</td>
        <td>${escapeHtml(log.newValue ?? '-')}</td>
        <td>${escapeHtml(log.reason || log.details || '-')}</td>
      </tr>
    `).join('');
  }
}

// EVENTOS: Login & Logout
loginForm.addEventListener('submit', event => {
  event.preventDefault();
  hideAlert(loginFeedback);

  const username = document.getElementById('login-username').value;
  const password = document.getElementById('login-password').value;

  const result = login(username, password);
  if (!result.ok) {
    showAlert(loginFeedback, result.message, 'error');
    return;
  }

  loginForm.reset();
  hideAlert(globalFeedback);
  renderAppState();
});

btnLogout.addEventListener('click', () => {
  logout('Logout manual realizado pelo usuário');
  renderAppState();
});

// EVENTOS: Navegação entre Abas
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    renderAllTables();
  });
});

// EVENTO: Registrar Temperatura
tempForm.addEventListener('submit', event => {
  event.preventDefault();
  hideAlert(globalFeedback);

  const chamber = tempChamberSelect.value;
  const value = document.getElementById('temp-value').value;
  const notes = document.getElementById('temp-notes').value;

  const res = registerTemperature({ chamber, value, notes });
  if (!res.ok) {
    showAlert(globalFeedback, res.message, 'error');
    return;
  }

  tempForm.reset();
  if (res.isExcursion) {
    showAlert(
      globalFeedback,
      `ALERTA DE EXCURSÃO (${res.record.value.toFixed(1)}°C)! Desvio ${res.autoDeviation.id} aberto automaticamente na aba Desvios & CAPA.`,
      'warn'
    );
  } else {
    showAlert(
      globalFeedback,
      `Leitura ${res.record.id} (${res.record.value.toFixed(1)}°C) registrada em conformidade e gravada no Audit Trail.`,
      'success'
    );
  }
  renderAllTables();
});

// EVENTOS: Abrir Modais de Correção e Desvio
tempTableBody.addEventListener('click', event => {
  const btn = event.target.closest('.btn-correct-temp');
  if (!btn) return;

  const record = getTemperatureRecords().find(r => r.id === btn.dataset.id);
  if (!record) return;

  document.getElementById('correct-record-id').value = record.id;
  document.getElementById('correct-new-value').value = record.value;
  document.getElementById('correct-summary').textContent =
    `${record.id} • ${record.chamber} • Valor atual: ${Number(record.value).toFixed(1)}°C`;

  hideAlert(correctFeedback);
  modalCorrect.classList.remove('hidden');
});

devTableBody.addEventListener('click', event => {
  const btn = event.target.closest('.btn-close-dev');
  if (!btn) return;

  const dev = getDeviations().find(d => d.id === btn.dataset.id);
  if (!dev) return;

  document.getElementById('dev-id').value = dev.id;
  document.getElementById('dev-summary').textContent =
    `${dev.id} • ${dev.chamber} • Excursão registrada: ${Number(dev.recordedTemp).toFixed(1)}°C`;

  hideAlert(devFeedback);
  modalDeviation.classList.remove('hidden');
});

// Fechar Modais
document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.closeModal).classList.add('hidden');
  });
});

// Submeter Correção de Temperatura
correctForm.addEventListener('submit', event => {
  event.preventDefault();
  hideAlert(correctFeedback);

  const res = correctTemperature({
    recordId: document.getElementById('correct-record-id').value,
    newValue: document.getElementById('correct-new-value').value,
    reason: document.getElementById('correct-reason').value,
    password: document.getElementById('correct-password').value
  });

  if (!res.ok) {
    showAlert(correctFeedback, res.message, 'error');
    return;
  }

  correctForm.reset();
  modalCorrect.classList.add('hidden');
  showAlert(globalFeedback, `Registro ${res.record.id} corrigido com Assinatura Eletrônica validada.`, 'success');
  renderAllTables();
});

// Submeter Encerramento de Desvio
deviationForm.addEventListener('submit', event => {
  event.preventDefault();
  hideAlert(devFeedback);

  const res = closeDeviation({
    deviationId: document.getElementById('dev-id').value,
    rootCause: document.getElementById('dev-root-cause').value,
    capaAction: document.getElementById('dev-capa').value,
    password: document.getElementById('dev-password').value
  });

  if (!res.ok) {
    showAlert(devFeedback, res.message, 'error');
    return;
  }

  deviationForm.reset();
  modalDeviation.classList.add('hidden');
  showAlert(globalFeedback, `Desvio ${res.deviation.id} encerrado com sucesso e registrado no Audit Trail.`, 'success');
  renderAllTables();
});

// Exportar Evidência do Audit Trail em CSV
document.getElementById('btn-export-audit').addEventListener('click', () => {
  const logs = fetchAuditLogs();
  const header = ['DataHora', 'Usuario', 'Acao', 'Alvo', 'ValorAnterior', 'NovoValor', 'Motivo'];
  const rows = logs.map(l => [
    l.timestampBR || formatDateTime(l.timestampISO || l.timestamp || l.date),
    l.user || l.username || '',
    l.action || '',
    l.target || l.entity || '',
    l.oldValue ?? '',
    l.newValue ?? '',
    l.reason || l.details || ''
  ].map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(';'));

  const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `vaxtemp_audit_trail_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
});

// Boot inicial
renderAppState();
// js/storage.js
// Camada de persistência de dados (Simulação de Banco de Dados no navegador)

const KEYS = {
  USERS: 'vaxtemp_users',
  READINGS: 'vaxtemp_readings',
  DEVIATIONS: 'vaxtemp_deviations',
  AUDIT: 'vaxtemp_audit',
  SESSION: 'vaxtemp_session'
};

// Usuários iniciais para teste dos perfis (URS-01)
const DEFAULT_USERS = [
  {
    username: 'operador',
    name: 'Carlos Silva (Operador)',
    password: '123',
    role: 'OPERADOR',
    failedAttempts: 0,
    lockedUntil: null
  },
  {
    username: 'admin',
    name: 'Gustavo Sampaio (QA / Admin)',
    password: 'admin',
    role: 'ADMIN',
    failedAttempts: 0,
    lockedUntil: null
  }
];

// Inicializa o banco na primeira execução
export function initStorage() {
  if (!localStorage.getItem(KEYS.USERS)) {
    localStorage.setItem(KEYS.USERS, JSON.stringify(DEFAULT_USERS));
  }
  if (!localStorage.getItem(KEYS.READINGS)) {
    localStorage.setItem(KEYS.READINGS, JSON.stringify([]));
  }
  if (!localStorage.getItem(KEYS.DEVIATIONS)) {
    localStorage.setItem(KEYS.DEVIATIONS, JSON.stringify([]));
  }
  if (!localStorage.getItem(KEYS.AUDIT)) {
    localStorage.setItem(KEYS.AUDIT, JSON.stringify([]));
  }
}

export function getData(keyName) {
  const raw = localStorage.getItem(KEYS[keyName]);
  return raw ? JSON.parse(raw) : [];
}

export function saveData(keyName, data) {
  localStorage.setItem(KEYS[keyName], JSON.stringify(data));
}

export function getSession() {
  const raw = sessionStorage.getItem(KEYS.SESSION);
  return raw ? JSON.parse(raw) : null;
}

export function saveSession(user) {
  sessionStorage.setItem(KEYS.SESSION, JSON.stringify(user));
}

export function clearSession() {
  sessionStorage.removeItem(KEYS.SESSION);
}
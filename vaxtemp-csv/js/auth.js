// js/auth.js
// Módulo de Controle de Acesso, Bloqueio, Assinatura Eletrônica e Timeout
// Atende: URS-01, URS-02, URS-07, URS-09 | FDA 21 CFR Part 11 | IN 134/2022

import { getData, saveData, getSession, saveSession, clearSession } from './storage.js';
import { logAudit } from './audit.js';

const MAX_ATTEMPTS = 3;
const LOCK_DURATION_MS = 2 * 60 * 1000; // 2 minutos de bloqueio para demonstração
const INACTIVITY_LIMIT_MS = 2 * 60 * 1000; // 2 minutos sem mexer derruba a sessão

let inactivityTimer = null;

/**
 * Autentica o usuário e aplica bloqueio após 3 tentativas inválidas (URS-01 e URS-02)
 */
export function login(username, password) {
  const users = getData('USERS');
  const userIndex = users.findIndex(u => u.username === username.trim().toLowerCase());

  if (userIndex === -1) {
    logAudit({
      user: username || 'DESCONHECIDO',
      action: 'FALHA_LOGIN',
      target: 'Sistema',
      reason: 'Usuário inexistente informado na tela de acesso'
    });
    return { ok: false, message: 'Usuário ou senha inválidos.' };
  }

  const user = users[userIndex];
  const now = Date.now();

  // Verifica se a conta está bloqueada no momento
  if (user.lockedUntil && now < user.lockedUntil) {
    const secondsLeft = Math.ceil((user.lockedUntil - now) / 1000);
    logAudit({
      user: user.username,
      action: 'TENTATIVA_CONTA_BLOQUEADA',
      target: 'Controle de Acesso',
      reason: `Tentativa de acesso durante bloqueio (${secondsLeft}s restantes)`
    });
    return {
      ok: false,
      message: `Conta bloqueada por excesso de tentativas. Aguarde ${secondsLeft} segundos.`
    };
  }

  // Libera bloqueio expirado automaticamente
  if (user.lockedUntil && now >= user.lockedUntil) {
    user.lockedUntil = null;
    user.failedAttempts = 0;
  }

  // Validação da senha
  if (user.password !== password) {
    user.failedAttempts += 1;

    if (user.failedAttempts >= MAX_ATTEMPTS) {
      user.lockedUntil = now + LOCK_DURATION_MS;
      users[userIndex] = user;
      saveData('USERS', users);

      logAudit({
        user: user.username,
        action: 'BLOQUEIO_CONTA',
        target: 'Controle de Acesso',
        oldValue: 'Ativa',
        newValue: 'Bloqueada (2 min)',
        reason: '3 tentativas consecutivas de senha incorreta (URS-02)'
      });

      return {
        ok: false,
        message: 'Conta bloqueada após 3 tentativas inválidas! Evento registrado no Audit Trail.'
      };
    }

    users[userIndex] = user;
    saveData('USERS', users);

    const restantes = MAX_ATTEMPTS - user.failedAttempts;
    logAudit({
      user: user.username,
      action: 'FALHA_LOGIN',
      target: 'Controle de Acesso',
      reason: `Senha incorreta (restam ${restantes} tentativa(s))`
    });

    return {
      ok: false,
      message: `Senha incorreta. Tentativas restantes antes do bloqueio: ${restantes}.`
    };
  }

  // Login bem-sucedido: zera contador de falhas e cria sessão
  user.failedAttempts = 0;
  user.lockedUntil = null;
  users[userIndex] = user;
  saveData('USERS', users);

  const sessionUser = {
    username: user.username,
    name: user.name,
    role: user.role
  };
  saveSession(sessionUser);

  logAudit({
    user: user.username,
    action: 'LOGIN_SUCESSO',
    target: 'Sessão',
    newValue: `Perfil: ${user.role}`,
    reason: 'Autenticação concluída com sucesso'
  });

  return { ok: true, user: sessionUser };
}

/**
 * Encerra a sessão manualmente ou por timeout (URS-09)
 */
export function logout(reason = 'Logout solicitado pelo usuário') {
  const current = getSession();
  if (current) {
    logAudit({
      user: current.username,
      action: reason.includes('inatividade') ? 'LOGOUT_TIMEOUT' : 'LOGOUT',
      target: 'Sessão',
      reason
    });
  }
  stopInactivityMonitor();
  clearSession();
}

/**
 * Assinatura Eletrônica (URS-07 - FDA 21 CFR Part 11)
 * Exige reconfirmar a senha e declarar o significado da assinatura antes de ações críticas.
 */
export function verifyElectronicSignature(password, meaning) {
  const current = getSession();
  if (!current) {
    return { ok: false, message: 'Sessão expirada. Faça login novamente.' };
  }
  if (!meaning || meaning.trim().length < 5) {
    return { ok: false, message: 'Informe o significado/motivo da assinatura eletrônica.' };
  }

  const users = getData('USERS');
  const fullUser = users.find(u => u.username === current.username);

  if (!fullUser || fullUser.password !== password) {
    logAudit({
      user: current.username,
      action: 'FALHA_ASSINATURA_ELETRONICA',
      target: 'Assinatura Eletrônica',
      reason: 'Senha inválida durante tentativa de assinatura crítica (URS-07)'
    });
    return { ok: false, message: 'Assinatura eletrônica recusada: senha incorreta.' };
  }

  logAudit({
    user: current.username,
    action: 'ASSINATURA_ELETRONICA_VALIDADA',
    target: 'Assinatura Eletrônica',
    newValue: meaning.trim(),
    reason: 'Reautenticação conforme FDA 21 CFR Part 11'
  });

  return { ok: true, signedBy: current.name, meaning: meaning.trim() };
}

/**
 * Monitora inatividade do usuário e encerra a sessão automaticamente (URS-09)
 */
export function startInactivityMonitor(onTimeoutCallback) {
  const resetTimer = () => {
    clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => {
      if (getSession()) {
        logout('Sessão encerrada automaticamente por inatividade (URS-09)');
        if (typeof onTimeoutCallback === 'function') {
          onTimeoutCallback();
        }
      }
    }, INACTIVITY_LIMIT_MS);
  };

  ['click', 'keydown', 'mousemove'].forEach(evt => {
    window.addEventListener(evt, resetTimer, { passive: true });
  });

  resetTimer();
}

export function stopInactivityMonitor() {
  clearTimeout(inactivityTimer);
}
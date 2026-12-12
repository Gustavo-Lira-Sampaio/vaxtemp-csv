// deviations.js
// Módulo de Gestão de Desvios e CAPA (Ação Corretiva e Preventiva)
// Atende: URS-08 | GAMP 5 | IN 134/2022

import { getData, saveData, getSession } from './storage.js';
import { logAudit } from './audit.js';
import { verifyElectronicSignature } from './auth.js';

/**
 * Retorna todos os desvios registrados (mais recentes primeiro)
 */
export function getDeviations() {
  const list = getData('DEVIATIONS') || [];
  return [...list].reverse();
}

/**
 * Abre um desvio automaticamente quando ocorre excursão de temperatura (< 2°C ou > 8°C)
 */
export function openDeviationFromExcursion(tempRecord) {
  const deviations = getData('DEVIATIONS') || [];
  const nextNumber = String(deviations.length + 1).padStart(4, '0');

  const newDeviation = {
    id: `DEV-${nextNumber}`,
    tempRecordId: tempRecord.id,
    chamber: tempRecord.chamber,
    recordedTemp: tempRecord.value,
    status: 'ABERTO',
    openedAt: new Date().toISOString(),
    openedBy: tempRecord.recordedBy,
    description: `Excursão térmica detectada (${tempRecord.value.toFixed(1)}°C) fora da faixa permitida (2.0°C a 8.0°C).`,
    rootCause: '',
    capaAction: '',
    closedBy: null,
    closedAt: null
  };

  deviations.push(newDeviation);
  saveData('DEVIATIONS', deviations);

  logAudit({
    user: tempRecord.recordedBy,
    action: 'ABERTURA_DESVIO_AUTO',
    target: `${newDeviation.id} (${tempRecord.chamber})`,
    newValue: `Temp: ${tempRecord.value.toFixed(1)}°C | Status: ABERTO`,
    reason: `Excursão automática vinculada ao registro ${tempRecord.id} (URS-08)`
  });

  return newDeviation;
}

/**
 * Encerra um desvio com investigação de causa raiz, plano CAPA e Assinatura Eletrônica
 * Apenas usuários com perfil ADMIN podem aprovar o encerramento.
 */
export function closeDeviation({ deviationId, rootCause, capaAction, password }) {
  const current = getSession();
  if (!current) {
    return { ok: false, message: 'Sessão expirada. Faça login novamente.' };
  }

  if (current.role !== 'ADMIN') {
    logAudit({
      user: current.username,
      action: 'ACESSO_NEGADO_DESVIO',
      target: deviationId,
      reason: 'Tentativa de encerrar desvio sem perfil ADMIN'
    });
    return { ok: false, message: 'Acesso negado: apenas Administrador/QA pode encerrar desvios.' };
  }

  if (!rootCause || rootCause.trim().length < 10) {
    return { ok: false, message: 'Descreva a Causa Raiz com pelo menos 10 caracteres.' };
  }

  if (!capaAction || capaAction.trim().length < 10) {
    return { ok: false, message: 'Descreva o Plano CAPA com pelo menos 10 caracteres.' };
  }

  // Exige Assinatura Eletrônica (FDA 21 CFR Part 11)
  const signature = verifyElectronicSignature(
    password,
    `Aprovação de CAPA e encerramento do desvio ${deviationId}`
  );
  if (!signature.ok) {
    return signature;
  }

  const deviations = getData('DEVIATIONS') || [];
  const index = deviations.findIndex(d => d.id === deviationId);

  if (index === -1) {
    return { ok: false, message: 'Desvio não encontrado.' };
  }

  if (deviations[index].status === 'ENCERRADO') {
    return { ok: false, message: 'Este desvio já foi encerrado e não pode ser alterado.' };
  }

  deviations[index].status = 'ENCERRADO';
  deviations[index].rootCause = rootCause.trim();
  deviations[index].capaAction = capaAction.trim();
  deviations[index].closedBy = current.username;
  deviations[index].closedAt = new Date().toISOString();

  saveData('DEVIATIONS', deviations);

  logAudit({
    user: current.username,
    action: 'ENCERRAMENTO_DESVIO',
    target: deviationId,
    oldValue: 'Status: ABERTO',
    newValue: `Status: ENCERRADO | CAPA: ${capaAction.trim()}`,
    reason: `Causa raiz: ${rootCause.trim()}`
  });

  return { ok: true, deviation: deviations[index] };
}
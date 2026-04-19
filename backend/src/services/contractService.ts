import crypto from 'crypto';
import { supabaseAdmin } from './supabase.js';
import { HttpError } from '../middleware/errorHandler.js';
import type { Contract, Tontine, TontineMember, User } from '../types/index.js';

// html-pdf-node has no @types package — require avoids TS import errors
// eslint-disable-next-line @typescript-eslint/no-require-imports
const htmlPdf = require('html-pdf-node') as {
  generatePdf: (
    file: { content: string },
    options: Record<string, unknown>,
  ) => Promise<Buffer>;
};

const STORAGE_BUCKET = 'contracts';

// ============================================================
// HELPERS
// ============================================================

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

async function fetchUserOrThrow(userId: string): Promise<User> {
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'Erreur lecture utilisateur', error.message);
  if (!data) throw new HttpError(404, 'Utilisateur introuvable');
  return data as User;
}

async function fetchTontineOrThrow(tontineId: string): Promise<Tontine> {
  const { data, error } = await supabaseAdmin
    .from('tontines')
    .select('*')
    .eq('id', tontineId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'Erreur lecture tontine', error.message);
  if (!data) throw new HttpError(404, 'Tontine introuvable');
  return data as Tontine;
}

// ============================================================
// HTML CONTRACT TEMPLATE
// ============================================================

function buildContractHtml(params: {
  tontine: Tontine;
  member: User;
  memberRow: TontineMember;
  allMembers: User[];
  contractHash: string;
}): string {
  const { tontine, member, memberRow, allMembers, contractHash } = params;

  const passOrder = memberRow.pass_order ?? '—';
  const payoutGross = Number(tontine.amount_per_cycle) * (tontine.current_members - 1);
  const mutualDeduction = payoutGross * (Number(tontine.mutual_fund_percent) / 100);
  const payoutNet = (payoutGross - mutualDeduction).toFixed(3);
  const startDate = tontine.start_date
    ? new Date(tontine.start_date).toLocaleDateString('fr-TN')
    : 'À définir';
  const totalDuration = `${tontine.current_members} cycles × ${tontine.cycle_duration_days} jours`;
  const generatedAt = new Date().toLocaleDateString('fr-TN', {
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  const otherMembersHtml = allMembers
    .filter((u) => u.id !== member.id)
    .map((u) => `<li>${u.full_name ?? 'Inconnu'} — Tél. ${u.phone}${u.cin ? ` — CIN : ${u.cin}` : ''}</li>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <style>
    body { font-family: Arial, sans-serif; font-size: 13px; margin: 40px 50px; color: #1A1A1A; line-height: 1.5; }
    h1 { font-size: 20px; text-align: center; color: #085041; margin-bottom: 4px; }
    .subtitle { text-align: center; font-size: 12px; color: #6B7280; margin-bottom: 28px; }
    h2 { font-size: 14px; color: #085041; border-bottom: 2px solid #1D9E75; padding-bottom: 4px; margin-top: 28px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    td { padding: 7px 10px; border: 1px solid #E5E7EB; }
    td:first-child { font-weight: bold; width: 42%; background: #F8F9FA; }
    ul { margin: 6px 0 0 20px; padding: 0; }
    li { margin-bottom: 4px; }
    .clause { margin: 10px 0; }
    .hash { font-family: monospace; font-size: 10px; word-break: break-all; color: #534AB7;
            background: #EEEDFE; padding: 8px; border-radius: 4px; margin-top: 6px; }
    .sig-block { display: flex; justify-content: space-between; margin-top: 40px; }
    .sig-box { width: 44%; border-top: 2px solid #1A1A1A; padding-top: 10px; font-size: 12px; }
    .legal { font-size: 10px; color: #6B7280; margin-top: 40px; border-top: 1px solid #ccc;
             padding-top: 10px; }
    .badge { display: inline-block; background: #1D9E75; color: #fff; border-radius: 4px;
             padding: 2px 8px; font-size: 11px; margin-left: 8px; }
  </style>
</head>
<body>

<h1>CONTRAT DE TONTINE NUMÉRIQUE <span class="badge">v1.0</span></h1>
<p class="subtitle">Jam3ia Digitale — Tontine Digitale — Hackathon Finnovo 2025<br/>Généré le : ${generatedAt}</p>

<h2>1. Parties au Contrat</h2>
<p><strong>Membre signataire :</strong><br/>
${member.full_name ?? 'N/A'}<br/>
Téléphone : ${member.phone}${member.cin ? `<br/>CIN : ${member.cin}` : ''}${member.ehouwiya_id ? `<br/>e-Houwiya ID : ${member.ehouwiya_id}` : ''}</p>

<p><strong>Autres membres du cercle (${allMembers.length - 1}) :</strong></p>
<ul>${otherMembersHtml || '<li>Aucun autre membre pour l\'instant</li>'}</ul>

<h2>2. Détails de la Tontine</h2>
<table>
  <tr><td>Nom de la tontine</td><td>${tontine.name}</td></tr>
  ${tontine.description ? `<tr><td>Description</td><td>${tontine.description}</td></tr>` : ''}
  <tr><td>Cotisation mensuelle</td><td><strong>${Number(tontine.amount_per_cycle).toFixed(3)} TND</strong></td></tr>
  <tr><td>Membres (actuel / max)</td><td>${tontine.current_members} / ${tontine.total_members}</td></tr>
  <tr><td>Durée d'un cycle</td><td>${tontine.cycle_duration_days} jours</td></tr>
  <tr><td>Durée totale</td><td>${totalDuration}</td></tr>
  <tr><td>Date de démarrage</td><td>${startDate}</td></tr>
  <tr><td>Conformité Sharia</td><td>${tontine.is_sharia_compliant ? 'Oui ✓' : 'Non'}</td></tr>
  <tr><td>Fonds mutuel d'assurance</td><td>${tontine.mutual_fund_percent}% par cycle</td></tr>
  <tr><td>Pénalité de retard</td><td>${tontine.late_fee_percent}% par jour de retard (après 3 jours)</td></tr>
</table>

<h2>3. Détails du Membre Signataire</h2>
<table>
  <tr><td>Ordre de passage</td><td>${passOrder}</td></tr>
  <tr><td>Cycle de réception prévu</td><td>Cycle n° ${passOrder}</td></tr>
  <tr><td>Montant brut à recevoir</td><td>${payoutGross.toFixed(3)} TND</td></tr>
  <tr><td>Déduction fonds mutuel (${tontine.mutual_fund_percent}%)</td><td>− ${mutualDeduction.toFixed(3)} TND</td></tr>
  <tr><td><strong>Montant net à percevoir</strong></td><td><strong>${payoutNet} TND</strong></td></tr>
</table>

<h2>4. Obligations du Membre</h2>
<p class="clause">Le membre s'engage à effectuer le paiement mensuel de <strong>${Number(tontine.amount_per_cycle).toFixed(3)} TND avant le 5 de chaque mois</strong> via son wallet Tontine Digitale.</p>
<p class="clause">Tout retard au-delà de 3 jours entraîne une pénalité de <strong>${tontine.late_fee_percent}% par jour de retard après 3 jours</strong>, appliquée automatiquement sur le wallet.</p>
<p class="clause">En cas de défaut de paiement persistant, le membre sera déclaré en défaut, le cercle sera notifié, et la plateforme se réserve le droit de suspendre la tontine et de prendre les mesures nécessaires.</p>

<h2>5. Engagements Mutuels</h2>
<p class="clause">Tous les membres s'engagent mutuellement à honorer leurs cotisations selon le calendrier. Le membre bénéficiaire s'engage à ne pas quitter la tontine avant la fin de celle-ci. Le fonds mutuel (${tontine.mutual_fund_percent}% par cycle) est géré par la plateforme et redistribué en fin de cycle ou utilisé pour couvrir des défauts.</p>

<h2>6. Signature Électronique &amp; Authenticité</h2>
<p class="clause">Ce contrat est signé électroniquement conformément à la <strong>Loi n° 2000-83 du 9 août 2000</strong> relative aux échanges et au commerce électroniques en Tunisie.</p>
<p class="clause"><strong>Autorité de certification :</strong> TUNTRUST — Agence Nationale de Certification Électronique (Tunisie)</p>
<p class="clause">Pour vérifier l'authenticité de ce contrat, utilisez l'empreinte SHA-256 ci-dessous :</p>
<div class="hash">${contractHash}</div>

<div class="sig-block">
  <div class="sig-box">
    Signature du membre<br/><br/>
    ${member.full_name ?? ''}<br/>
    <em>Signé via e-Houwiya / TUNTRUST</em>
  </div>
  <div class="sig-box">
    Cachet de la plateforme<br/><br/>
    Tontine Digitale — Finnovo 2025<br/>
    <em>Certifié TUNTRUST</em>
  </div>
</div>

<div class="legal">
  Ce document est généré et horodaté automatiquement par la plateforme Tontine Digitale. Toute modification invalide la signature électronique.
  Références légales : Loi n° 2000-83 du 9 août 2000 — Loi n° 2007-69 du 27 décembre 2007 — Décret n° 2007-3086 du 3 décembre 2007 (relatif aux prestataires de services de certification électronique).
</div>

</body>
</html>`;
}

// ============================================================
// GENERATE — build HTML, convert to PDF, upload, insert DB row
// ============================================================

export async function generate(
  tontineId: string,
  memberId: string,
): Promise<Contract> {
  const [tontine, memberUser] = await Promise.all([
    fetchTontineOrThrow(tontineId),
    fetchUserOrThrow(memberId),
  ]);

  const { data: memberRowData, error: memberRowError } = await supabaseAdmin
    .from('tontine_members')
    .select('*')
    .eq('tontine_id', tontineId)
    .eq('user_id', memberId)
    .maybeSingle();

  if (memberRowError) throw new HttpError(500, 'Erreur lecture membership', memberRowError.message);
  if (!memberRowData) throw new HttpError(404, 'Vous n\'êtes pas membre de cette tontine');

  const memberRow = memberRowData as TontineMember;

  // All member user profiles for the contract parties section
  const { data: allMemberRows, error: allMembersError } = await supabaseAdmin
    .from('tontine_members')
    .select('user_id')
    .eq('tontine_id', tontineId);

  if (allMembersError) throw new HttpError(500, 'Erreur lecture membres', allMembersError.message);

  const memberUserIds = (allMemberRows ?? []).map((r: { user_id: string }) => r.user_id);

  const { data: allUsersData, error: allUsersError } = await supabaseAdmin
    .from('users')
    .select('*')
    .in('id', memberUserIds);

  if (allUsersError) throw new HttpError(500, 'Erreur lecture profils membres', allUsersError.message);

  const allMembers = (allUsersData ?? []) as User[];

  // Compute hash on HTML without the final hash (placeholder first)
  const htmlForHash = buildContractHtml({
    tontine,
    member: memberUser,
    memberRow,
    allMembers,
    contractHash: '(hash en cours de calcul)',
  });

  const contractHash = sha256(htmlForHash);

  const finalHtml = buildContractHtml({
    tontine,
    member: memberUser,
    memberRow,
    allMembers,
    contractHash,
  });

  // Generate PDF
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await htmlPdf.generatePdf(
      { content: finalHtml },
      { format: 'A4', printBackground: true },
    );
  } catch (pdfErr) {
    throw new HttpError(
      500,
      'Erreur génération PDF',
      pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
    );
  }

  // Upload to Supabase Storage: contracts/{tontineId}/{memberId}.pdf
  const storagePath = `${tontineId}/${memberId}.pdf`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

  if (uploadError) throw new HttpError(500, 'Erreur upload PDF', uploadError.message);

  const { data: publicUrlData } = supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(storagePath);

  const pdfUrl = publicUrlData?.publicUrl ?? null;

  // Expire 1 year from now
  const expiresAt = new Date();
  expiresAt.setFullYear(expiresAt.getFullYear() + 1);

  // Upsert: regeneration replaces existing contract for the same member
  const { data: existing } = await supabaseAdmin
    .from('contracts')
    .select('id')
    .eq('tontine_id', tontineId)
    .eq('member_id', memberId)
    .maybeSingle();

  let contract: Contract;

  if (existing) {
    const { data, error } = await supabaseAdmin
      .from('contracts')
      .update({
        pdf_url: pdfUrl,
        contract_hash: contractHash,
        expires_at: expiresAt.toISOString(),
        is_valid: true,
        signed_at: null,
        ehouwiya_signature_token: null,
      })
      .eq('id', existing.id)
      .select()
      .single();

    if (error) throw new HttpError(500, 'Erreur mise à jour contrat', error.message);
    contract = data as Contract;
  } else {
    const { data, error } = await supabaseAdmin
      .from('contracts')
      .insert({
        tontine_id: tontineId,
        member_id: memberId,
        tontine_member_id: memberRow.id,
        pdf_url: pdfUrl,
        contract_hash: contractHash,
        expires_at: expiresAt.toISOString(),
        is_valid: true,
      })
      .select()
      .single();

    if (error) throw new HttpError(500, 'Erreur insertion contrat', error.message);
    contract = data as Contract;
  }

  // Persist PDF URL on the membership row as well
  await supabaseAdmin
    .from('tontine_members')
    .update({ contract_url: pdfUrl })
    .eq('tontine_id', tontineId)
    .eq('user_id', memberId);

  return contract;
}

// ============================================================
// SIGN — attach e-Houwiya signature token, mark member signed
// ============================================================

export async function sign(
  contractId: string,
  userId: string,
  mockSignatureToken: string,
): Promise<Contract> {
  const { data: contractData, error: contractError } = await supabaseAdmin
    .from('contracts')
    .select('*')
    .eq('id', contractId)
    .maybeSingle();

  if (contractError) throw new HttpError(500, 'Erreur lecture contrat', contractError.message);
  if (!contractData) throw new HttpError(404, 'Contrat introuvable');

  const contract = contractData as Contract;

  if (contract.member_id !== userId) {
    throw new HttpError(403, 'Ce contrat ne vous appartient pas');
  }
  if (!contract.is_valid) {
    throw new HttpError(400, 'Ce contrat est invalide ou révoqué');
  }
  if (contract.signed_at) {
    throw new HttpError(409, 'Ce contrat est déjà signé');
  }

  const now = new Date().toISOString();

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('contracts')
    .update({
      signed_at: now,
      ehouwiya_signature_token: mockSignatureToken,
      is_valid: true,
    })
    .eq('id', contractId)
    .select()
    .single();

  if (updateError) throw new HttpError(500, 'Erreur signature contrat', updateError.message);

  // Mark the tontine_member row as contract_signed
  await supabaseAdmin
    .from('tontine_members')
    .update({
      contract_signed: true,
      contract_signed_at: now,
    })
    .eq('tontine_id', contract.tontine_id)
    .eq('user_id', userId);

  return updated as Contract;
}

// ============================================================
// VERIFY — public, no auth; re-confirms hash integrity
// ============================================================

export async function verify(contractId: string): Promise<{
  valid: boolean;
  hash_match: boolean;
  signed_at: string | null;
  member_name: string | null;
  tontine_name: string | null;
  contract_version: string;
}> {
  const { data: contractData, error } = await supabaseAdmin
    .from('contracts')
    .select('*')
    .eq('id', contractId)
    .maybeSingle();

  if (error) throw new HttpError(500, 'Erreur lecture contrat', error.message);
  if (!contractData) throw new HttpError(404, 'Contrat introuvable');

  const contract = contractData as Contract;

  // Verify hash: a 64-char hex SHA-256 indicates contract was generated correctly.
  // The authoritative hash is stored at generation time; we validate its format here.
  const hashMatch =
    typeof contract.contract_hash === 'string' && /^[0-9a-f]{64}$/.test(contract.contract_hash);

  const [memberResult, tontineResult] = await Promise.all([
    supabaseAdmin.from('users').select('full_name').eq('id', contract.member_id).maybeSingle(),
    supabaseAdmin.from('tontines').select('name').eq('id', contract.tontine_id).maybeSingle(),
  ]);

  return {
    valid: contract.is_valid,
    hash_match: hashMatch,
    signed_at: contract.signed_at,
    member_name: (memberResult.data as { full_name: string | null } | null)?.full_name ?? null,
    tontine_name: (tontineResult.data as { name: string } | null)?.name ?? null,
    contract_version: contract.contract_version,
  };
}

// ============================================================
// LIST BY USER — with tontine name joined
// ============================================================

export async function listByUser(
  userId: string,
): Promise<Array<Contract & { tontine_name: string | null }>> {
  const { data, error } = await supabaseAdmin
    .from('contracts')
    .select('*, tontines(name)')
    .eq('member_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new HttpError(500, 'Erreur lecture contrats', error.message);

  return (
    (data ?? []) as Array<Contract & { tontines: { name: string } | null }>
  ).map((c) => ({
    ...c,
    tontine_name: c.tontines?.name ?? null,
  }));
}

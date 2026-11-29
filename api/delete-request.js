import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  '';

function sanitizeStr(val, maxLen = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen).replace(/[<>]/g, '');
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(503).json({ error: 'Server configuration missing Supabase credentials' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const email = sanitizeStr(body.email, 200).toLowerCase();
    const reason = sanitizeStr(body.reason, 1500);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

    // Primary: insert into account_deletion_requests
    const { error: reqErr } = await supabase.from('account_deletion_requests').insert({
      user_email: email,
      reason: reason || 'User requested account deletion via web portal',
      source: 'website',
      status: 'PENDING'
    });

    if (reqErr) {
      // Fallback: store in feedback_reports if account_deletion_requests table isn't created yet
      const { error: fbErr } = await supabase.from('feedback_reports').insert({
        type: 'ACCOUNT_DELETION',
        status: 'NEW',
        user_contact: email,
        message: reason || 'User requested permanent account deletion via web portal.',
        diagnostics: {
          source: 'web_delete_account',
          user_agent: sanitizeStr(req.headers['user-agent'] || '', 200)
        }
      });

      if (fbErr) {
        return res.status(500).json({ error: 'Failed to submit deletion request. Please contact support.' });
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Account deletion request recorded and queued for processing.'
    });
  } catch (err) {
    return res.status(500).json({ error: 'Invalid request payload.' });
  }
}

import { withEmailDeliveryHint } from '@/lib/emailDeliveryHint'
import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const { email, captchaToken } = await request.json()
  const supabase = await createClient()

  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 })
  }

  if (!captchaToken) {
    return NextResponse.json({ error: 'CAPTCHA verification required.' }, { status: 400 })
  }

  // Send password reset email - Supabase handles user existence check
  // It will only send if the user exists in auth.users
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    captchaToken,
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/api/auth/callback?redirect=/reset-password`,
  })

  if (error) {
    console.error('Password reset error:', error.message)
  }

  // Always return success to prevent email enumeration attacks
  return NextResponse.json({
    message: withEmailDeliveryHint(
      'If an account with that email exists, we sent a password reset link.'
    ),
  })
}

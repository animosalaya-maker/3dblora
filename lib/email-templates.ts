export type RenderedEmail = { subject: string; html: string; text: string };

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#0f100e;font-family:Tahoma,Arial,sans-serif;color:#eee9df">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f100e;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#171815;border:1px solid #39352b;border-radius:16px;padding:32px">
<tr><td style="color:#d5b36f;letter-spacing:4px;font-size:18px;font-weight:bold;padding-bottom:20px">BLORA CAD</td></tr>
<tr><td style="font-size:15px;line-height:1.8;text-align:right">${bodyHtml}</td></tr>
<tr><td style="padding-top:24px;border-top:1px solid #2b2d29;color:#8a867d;font-size:12px;line-height:1.7">إذا لم تطلب هذا البريد يمكنك تجاهله بأمان. لن يطلب منك فريق BLORA CAD كلمة المرور أبداً.</td></tr>
</table></td></tr></table></body></html>`;
}

function button(url: string, label: string): string {
  return `<p style="margin:26px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#d2b16f;color:#17140e;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:9px">${escapeHtml(label)}</a></p>
<p style="color:#8a867d;font-size:12px;word-break:break-all;direction:ltr;text-align:left">${escapeHtml(url)}</p>`;
}

function greeting(name: string | null | undefined): string {
  return name ? `مرحباً ${escapeHtml(name)}،` : "مرحباً،";
}

export function verificationEmail(input: { name?: string | null; url: string }): RenderedEmail {
  const subject = "تأكيد بريدك الإلكتروني في BLORA CAD";
  const html = layout(subject, `<p>${greeting(input.name)}</p><p>اضغط الزر التالي لتأكيد بريدك الإلكتروني وتفعيل جميع ميزات حسابك. الرابط صالح لمدة 24 ساعة ويُستخدم مرة واحدة.</p>${button(input.url, "تأكيد البريد الإلكتروني")}`);
  const text = `${input.name ? `مرحباً ${input.name}،` : "مرحباً،"}\nلتأكيد بريدك الإلكتروني في BLORA CAD افتح الرابط التالي (صالح 24 ساعة):\n${input.url}\n`;
  return { subject, html, text };
}

export function passwordResetEmail(input: { name?: string | null; url: string }): RenderedEmail {
  const subject = "إعادة تعيين كلمة المرور في BLORA CAD";
  const html = layout(subject, `<p>${greeting(input.name)}</p><p>وصلنا طلب لإعادة تعيين كلمة مرور حسابك. الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة، وسيتم تسجيل خروجك من جميع الأجهزة بعد التغيير.</p>${button(input.url, "تعيين كلمة مرور جديدة")}`);
  const text = `${input.name ? `مرحباً ${input.name}،` : "مرحباً،"}\nلإعادة تعيين كلمة المرور في BLORA CAD افتح الرابط التالي (صالح 30 دقيقة):\n${input.url}\n`;
  return { subject, html, text };
}

export function passwordChangedEmail(input: { name?: string | null }): RenderedEmail {
  const subject = "تم تغيير كلمة مرور حسابك في BLORA CAD";
  const html = layout(subject, `<p>${greeting(input.name)}</p><p>تم تغيير كلمة مرور حسابك للتو. إذا لم تقم بذلك، استخدم خيار «نسيت كلمة المرور» فوراً لاستعادة حسابك.</p>`);
  const text = `${input.name ? `مرحباً ${input.name}،` : "مرحباً،"}\nتم تغيير كلمة مرور حسابك في BLORA CAD. إذا لم تقم بذلك فاستخدم «نسيت كلمة المرور» فوراً.\n`;
  return { subject, html, text };
}

export function projectInvitationEmail(input: { inviterName: string; projectName: string; roleLabel: string; url: string }): RenderedEmail {
  const subject = `دعوة للمشاركة في مشروع «${input.projectName}» على BLORA CAD`;
  const html = layout(subject, `<p>مرحباً،</p><p>دعاك <b>${escapeHtml(input.inviterName)}</b> للمشاركة في مشروع <b>${escapeHtml(input.projectName)}</b> بصلاحية <b>${escapeHtml(input.roleLabel)}</b>. سجّل الدخول (أو أنشئ حساباً) بهذا البريد نفسه ثم اقبل الدعوة. الرابط صالح لمدة 7 أيام ويُستخدم مرة واحدة.</p>${button(input.url, "قبول الدعوة")}`);
  const text = `دعاك ${input.inviterName} للمشاركة في مشروع «${input.projectName}» على BLORA CAD بصلاحية ${input.roleLabel}.\nلقبول الدعوة (صالحة 7 أيام) افتح الرابط وسجّل الدخول بهذا البريد نفسه:\n${input.url}\n`;
  return { subject, html, text };
}

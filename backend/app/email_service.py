"""Envío de emails transaccionales de Bonsole (SMTP local con STARTTLS)."""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from urllib.parse import quote

from . import config

logger = logging.getLogger("bonsole.email")


def _build_message(to: str, subject: str, text: str, html: str) -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{config.EMAIL_FROM_NAME} <{config.EMAIL_FROM_ADDRESS}>"
    msg["To"] = to
    # Cabeceras explícitas: algunos filtros penalizan correos transaccionales
    # sin Date/Message-ID o que generan respuestas automáticas (out of office).
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain="bonsole.es")
    msg["Auto-Submitted"] = "auto-generated"
    msg["X-Auto-Response-Suppress"] = "All"
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    return msg


def send_email(to: str, subject: str, text: str, html: str) -> bool:
    """Envía un email. Devuelve True si el servidor lo aceptó."""
    msg = _build_message(to, subject, text, html)
    try:
        if config.SMTP_USE_SSL:
            client: smtplib.SMTP = smtplib.SMTP_SSL(
                config.SMTP_HOST, config.SMTP_PORT, timeout=15
            )
        else:
            client = smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=15)
        with client:
            client.ehlo()
            if config.SMTP_USE_TLS and not config.SMTP_USE_SSL:
                client.starttls()
                client.ehlo()
            if config.SMTP_USER and config.SMTP_PASSWORD:
                client.login(config.SMTP_USER, config.SMTP_PASSWORD)
            client.send_message(msg)
        logger.info("Email enviado a %s (%s)", to, subject)
        return True
    except Exception as exc:  # noqa: BLE001 — no romper la petición por email
        logger.error("No se pudo enviar email a %s: %s", to, exc)
        return False


def send_password_reset_email(to: str, token: str) -> bool:
    link = f"{config.PUBLIC_BASE_URL}/#/reset-password?token={quote(token)}"
    text = (
        "Hola,\n\n"
        "Hemos recibido una petición para cambiar la contraseña de tu cuenta Bonsole.\n"
        f"Usa este enlace (válido durante 30 minutos):\n{link}\n\n"
        "Si no has sido tú, ignora este email y tu contraseña seguirá igual.\n\n"
        "— Bonsole"
    )
    html = f"""<!doctype html><html><body style="font-family:Arial,sans-serif;color:#333">
      <h2 style="color:#7b2338">Bonsole</h2>
      <p>Hola,</p>
      <p>Hemos recibido una petición para cambiar la contraseña de tu cuenta.</p>
      <p><a href="{link}" style="background:#7b2338;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block">Restablecer contraseña</a></p>
      <p class="small">El enlace caduca en 30 minutos y solo se puede usar una vez.</p>
      <p>Si no has sido tú, ignora este email.</p>
      <p>— Bonsole</p>
    </body></html>"""
    return send_email(to, "Bonsole · Restablece tu contraseña", text, html)

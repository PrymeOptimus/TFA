<?php
/**
 * Agentic Innovations — contact form handler (Hostinger shared hosting / PHP mail).
 *
 * SETUP:
 * 1. In hPanel > Emails, create the mailbox used in $FROM (it must be on your domain,
 *    or Hostinger may reject/spam-flag the message).
 * 2. Set $TO to the inbox that should receive leads.
 */

$TO      = 'hello@agenticinnovations.io';      // where leads are delivered
$FROM    = 'no-reply@agenticinnovations.io';   // must be a mailbox on your domain
$SUBJECT = 'New discovery call request — agenticinnovations.io';

// ---------------------------------------------------------------------------

header('X-Content-Type-Options: nosniff');
$wantsJson = isset($_SERVER['HTTP_ACCEPT']) && strpos($_SERVER['HTTP_ACCEPT'], 'application/json') !== false;

function respond($ok, $error = '') {
    global $wantsJson;
    if ($wantsJson) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code($ok ? 200 : 400);
        echo json_encode(['ok' => $ok, 'error' => $error]);
    } else {
        header('Location: ' . ($ok ? '/thanks.html' : '/#contact'), true, 303);
    }
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit('Method not allowed');
}

// Honeypot: bots fill hidden fields. Pretend success.
if (!empty($_POST['website'])) {
    respond(true);
}

// Basic rate limit: 1 submission per 30 seconds per session
session_start();
if (isset($_SESSION['last_submit']) && (time() - $_SESSION['last_submit']) < 30) {
    respond(false, 'Please wait a moment before sending again.');
}

function clean($v, $max) {
    $v = trim((string)$v);
    $v = str_replace(["\r", "\n", "%0a", "%0d"], ' ', $v); // header-injection guard
    return mb_substr(strip_tags($v), 0, $max);
}

$name    = clean($_POST['name'] ?? '', 120);
$company = clean($_POST['company'] ?? '', 160);
$email   = clean($_POST['email'] ?? '', 200);
$phone   = clean($_POST['phone'] ?? '', 40);
$message = mb_substr(trim(strip_tags((string)($_POST['message'] ?? ''))), 0, 5000);

if ($name === '' || $message === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(false, 'Missing or invalid fields.');
}

$body  = "New discovery call request\n";
$body .= "==========================\n\n";
$body .= "Name:    $name\n";
$body .= "Company: " . ($company ?: '-') . "\n";
$body .= "Email:   $email\n";
$body .= "Phone:   " . ($phone ?: '-') . "\n\n";
$body .= "What they want to hand off:\n$message\n\n";
$body .= "---\nSubmitted: " . date('Y-m-d H:i:s T') . "\n";
$body .= "IP: " . ($_SERVER['REMOTE_ADDR'] ?? 'unknown') . "\n";

$headers  = "From: Agentic Innovations Website <$FROM>\r\n";
$headers .= "Reply-To: $name <$email>\r\n";
$headers .= "MIME-Version: 1.0\r\n";
$headers .= "Content-Type: text/plain; charset=UTF-8\r\n";

$sent = @mail($TO, '=?UTF-8?B?' . base64_encode($SUBJECT) . '?=', $body, $headers, "-f$FROM");

if ($sent) {
    $_SESSION['last_submit'] = time();
    respond(true);
}
respond(false, 'Mail could not be sent.');

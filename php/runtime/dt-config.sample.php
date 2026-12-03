<?php
/* Copy this file to dt-config.php (same folder as index.php) and fill in your CJ API key.
 * dt-config.php is never served (.htaccess) and must never be committed to git.
 * CJ key: CJ Dropshipping → My CJ → Authorization → API → API Key. */
return [
    'cj_api_key' => '',            // required for live variations and shipping quotes
    'cj_start_country' => 'CN',    // warehouse country CJ quotes from
    'cj_markup' => 1.2,            // product price shown = CJ price × this (shipping is shown at CJ cost)
    'cj_ip_limit' => 40,           // live CJ calls per visitor IP per 10 minutes; cached answers are free
    // 'cache_dir' => '/home/USER/dealstrend-cj-cache',  // optional: a writable folder outside the web root
];

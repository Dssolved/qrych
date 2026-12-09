// consumer.oofd.kz serves only its leaf certificate without the GoGetSSL intermediate.
// Browsers and iOS fetch the missing intermediate on their own (AIA), Android does not,
// so we ship the intermediate as an extra trust anchor for OFD domains only.
// On 2026-11-29 oofd renewed its certificate under another GoGetSSL intermediate («SSL CA 2», Sectigo R46),
// again without sending it: every oofd receipt failed on Android as «no connection» until it was added here.
// The older one stays, for a server that still has the former certificate. A new one: the CA Issuers address in
// the leaf (`openssl s_client … | openssl x509 -noout -ext authorityInfoAccess`), DEVELOPMENT → «Сертификат oofd».
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const CERTS = ['gogetssl_rsa_dv_ca', 'gogetssl_rsa_dv_ssl_ca_2'];
const OFD_DOMAINS = ['oofd.kz'];
// Plain http only in QRych Dev: its dev client talks to Metro over http. The real QRych asks OFDs
// and the national catalog over https only (QR links on http are turned into https first).
const CLEARTEXT = process.env.APP_VARIANT === 'development';

const networkSecurityConfig = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="${CLEARTEXT}">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config>
${OFD_DOMAINS.map((d) => `    <domain includeSubdomains="true">${d}</domain>`).join('\n')}
    <trust-anchors>
      <certificates src="system" />
${CERTS.map((c) => `      <certificates src="@raw/${c}" />`).join('\n')}
    </trust-anchors>
  </domain-config>
</network-security-config>
`;

const withOfdCertificates = (config) => {
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
      fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
      fs.mkdirSync(path.join(res, 'raw'), { recursive: true });
      fs.writeFileSync(path.join(res, 'xml/network_security_config.xml'), networkSecurityConfig);
      for (const cert of CERTS) {
        fs.copyFileSync(
          path.join(cfg.modRequest.projectRoot, 'assets/certs', `${cert}.crt`),
          path.join(res, 'raw', `${cert}.crt`),
        );
      }
      return cfg;
    },
  ]);

  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return cfg;
  });
};

module.exports = withOfdCertificates;

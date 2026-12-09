package expo.modules.missingintermediate

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.SSLEngine
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager

/**
 * The system's trust decision, unchanged, with one thing a browser does and Android does not: when a server sends
 * its certificate without the intermediate that links it to a root («Trust anchor for certification path not
 * found»), the intermediate is downloaded from the address written in the certificate itself (Authority
 * Information Access, «CA Issuers») and the system is asked again with the chain completed.
 *
 * Safe by construction: what is downloaded is only offered to the system's own check, which still has to reach a
 * root the phone trusts. A forged or wrong download makes the check fail as before. Downloads are remembered for
 * the app's run; at most MAX_FETCHES links are added to one chain.
 */
class MissingIntermediateTrustManager(private val system: X509TrustManager) : X509ExtendedTrustManager() {
  private val extended = system as? X509ExtendedTrustManager

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket?) =
    withMissingIntermediates(chain) { c -> if (extended != null) extended.checkServerTrusted(c, authType, socket) else system.checkServerTrusted(c, authType) }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine?) =
    withMissingIntermediates(chain) { c -> if (extended != null) extended.checkServerTrusted(c, authType, engine) else system.checkServerTrusted(c, authType) }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) =
    withMissingIntermediates(chain) { c -> system.checkServerTrusted(c, authType) }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket?) {
    if (extended != null) extended.checkClientTrusted(chain, authType, socket) else system.checkClientTrusted(chain, authType)
  }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine?) {
    if (extended != null) extended.checkClientTrusted(chain, authType, engine) else system.checkClientTrusted(chain, authType)
  }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = system.checkClientTrusted(chain, authType)

  override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers

  /** Runs the system's check; when it refuses, adds the missing links one by one and asks it again. */
  private fun withMissingIntermediates(chain: Array<X509Certificate>, check: (Array<X509Certificate>) -> Unit) {
    var current = chain
    for (step in 0..MAX_FETCHES) {
      try {
        check(current)
        return
      } catch (e: CertificateException) {
        if (step == MAX_FETCHES || current.isEmpty()) throw e
        current = current + (issuerOf(current.last()) ?: throw e)
      }
    }
  }

  /** The certificate that issued this one, from its CA Issuers address; null for a root or when none can be had. */
  private fun issuerOf(cert: X509Certificate): X509Certificate? {
    if (cert.subjectX500Principal == cert.issuerX500Principal) return null
    for (url in caIssuers(cert)) {
      val found = cache[url] ?: download(url)?.firstOrNull { it.subjectX500Principal == cert.issuerX500Principal && signs(it, cert) }
      if (found != null) {
        cache[url] = found
        return found
      }
    }
    return null
  }

  private fun signs(issuer: X509Certificate, cert: X509Certificate) =
    try {
      cert.verify(issuer.publicKey)
      true
    } catch (e: Exception) {
      false
    }

  companion object {
    private const val MAX_FETCHES = 2
    private const val MAX_BYTES = 64 * 1024
    private const val TIMEOUT_MS = 8_000
    private val cache = ConcurrentHashMap<String, X509Certificate>()

    // id-ad-caIssuers (1.3.6.1.5.5.7.48.2) as DER, then a uniformResourceIdentifier ([6], tag 0x86)
    private val CA_ISSUERS = byteArrayOf(0x06, 0x08, 0x2B, 0x06, 0x01, 0x05, 0x05, 0x07, 0x30, 0x02)

    /** The CA Issuers addresses in a certificate's Authority Information Access extension. */
    fun caIssuers(cert: X509Certificate): List<String> {
      val ext = cert.getExtensionValue("1.3.6.1.5.5.7.1.1") ?: return emptyList()
      return caIssuers(ext)
    }

    internal fun caIssuers(der: ByteArray): List<String> {
      val urls = mutableListOf<String>()
      var i = 0
      while (i <= der.size - CA_ISSUERS.size) {
        if (CA_ISSUERS.indices.all { der[i + it] == CA_ISSUERS[it] }) {
          var p = i + CA_ISSUERS.size
          if (p < der.size && der[p] == 0x86.toByte()) {
            p++
            var len = der.getOrNull(p++)?.toInt()?.and(0xFF) ?: break
            if (len == 0x81) len = der.getOrNull(p++)?.toInt()?.and(0xFF) ?: break
            else if (len == 0x82) {
              len = ((der.getOrNull(p)?.toInt() ?: break) and 0xFF shl 8) or ((der.getOrNull(p + 1)?.toInt() ?: break) and 0xFF)
              p += 2
            }
            if (p + len <= der.size) urls.add(String(der, p, len, Charsets.US_ASCII))
          }
        }
        i++
      }
      return urls.filter { it.startsWith("http://") || it.startsWith("https://") }
    }

    /**
     * Certificates at a CA Issuers address (DER, PEM or PKCS#7). These addresses are plain http by design, and the
     * app's network security config forbids cleartext for its own requests: a bare socket, HTTP/1.0, no redirects.
     * Nothing read here is trusted by itself (see the class).
     */
    private fun download(url: String): List<X509Certificate>? =
      try {
        val uri = URI(url)
        val body = if (uri.scheme == "http") httpGet(uri) else uri.toURL().openStream().use { readCapped(it) }
        body?.let { CertificateFactory.getInstance("X.509").generateCertificates(ByteArrayInputStream(it)).filterIsInstance<X509Certificate>() }
      } catch (e: Exception) {
        null
      }

    private fun httpGet(uri: URI): ByteArray? {
      Socket().use { socket ->
        socket.connect(InetSocketAddress(uri.host, if (uri.port > 0) uri.port else 80), TIMEOUT_MS)
        socket.soTimeout = TIMEOUT_MS
        val path = (uri.rawPath?.ifEmpty { "/" } ?: "/") + (uri.rawQuery?.let { "?$it" } ?: "")
        socket.getOutputStream().write("GET $path HTTP/1.0\r\nHost: ${uri.host}\r\nConnection: close\r\n\r\n".toByteArray(Charsets.US_ASCII))
        val response = readCapped(socket.getInputStream()) ?: return null
        val headerEnd = (0..response.size - 4).firstOrNull {
          response[it] == '\r'.code.toByte() && response[it + 1] == '\n'.code.toByte() && response[it + 2] == '\r'.code.toByte() && response[it + 3] == '\n'.code.toByte()
        } ?: return null
        val status = String(response, 0, headerEnd, Charsets.US_ASCII).lineSequence().first()
        if (!status.matches(Regex("HTTP/1\\.[01] 200\\b.*"))) return null
        return response.copyOfRange(headerEnd + 4, response.size)
      }
    }

    private fun readCapped(input: java.io.InputStream): ByteArray? {
      val out = ByteArrayOutputStream()
      val buf = ByteArray(8192)
      while (true) {
        val n = input.read(buf)
        if (n < 0) break
        out.write(buf, 0, n)
        if (out.size() > MAX_BYTES) return null
      }
      return out.toByteArray()
    }
  }
}

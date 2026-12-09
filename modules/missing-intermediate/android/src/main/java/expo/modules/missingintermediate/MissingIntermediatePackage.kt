package expo.modules.missingintermediate

import android.app.Application
import android.content.Context
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import java.security.KeyStore
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Every HTTP client of the app (expo/fetch and React Native's networking both take theirs from OkHttpClientProvider)
 * gets a trust manager that fetches a server's missing intermediate certificate itself, as browsers and iOS do.
 * oofd sends only its own certificate: Android refused it until the intermediate was shipped in the app, and broke
 * again each time oofd moved to another intermediate (2026-11-29). See MissingIntermediateTrustManager.
 */
class MissingIntermediatePackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        // the platform's own: it keeps the network security config (the shipped oofd intermediates, cleartext rules)
        val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        factory.init(null as KeyStore?)
        val system = factory.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull() ?: return
        val trust = MissingIntermediateTrustManager(system)
        val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
        OkHttpClientProvider.setOkHttpClientFactory {
          OkHttpClientProvider.createClientBuilder(application).sslSocketFactory(tls.socketFactory, trust).build()
        }
      }
    })
}

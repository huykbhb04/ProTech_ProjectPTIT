import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';

import { API_URL } from '../lib/config';
import { isWebUrl } from '../lib/payment';

// onUrl returns true when the address means the checkout is over.
export default function Checkout({ source, onUrl }) {
    return (
        <WebView
            source={source.html ? { html: source.html, baseUrl: API_URL } : source}
            originWhitelist={['*']}
            startInLoadingState
            onShouldStartLoadWithRequest={({ url }) => {
                if (onUrl(url)) return false;
                if (isWebUrl(url)) return true;
                // A banking app link; the WebView cannot open it itself.
                Linking.openURL(url).catch(() => {});
                return false;
            }}
            // Android does not ask before every redirect, so watch the address too.
            onNavigationStateChange={({ url }) => { onUrl(url); }}
        />
    );
}

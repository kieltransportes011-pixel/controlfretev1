package com.controlfrete.app;

import android.Manifest;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.util.PermissionHelper;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Bridge bridge = getBridge();
        if (bridge != null) bridge.getWebView().setWebChromeClient(new ApproximateLocationClient(bridge));
    }

    // O Capacitor sempre pede o local exato junto com o aproximado e, no Android 11
    // ou mais antigo, recusa tudo se o exato não estiver no manifesto. O app só usa
    // o aproximado (ponto de partida da rota), então pedimos só ele.
    private static class ApproximateLocationClient extends BridgeWebChromeClient {

        private static final String COARSE = Manifest.permission.ACCESS_COARSE_LOCATION;

        private final Bridge bridge;
        private final ActivityResultLauncher<String> launcher;
        private GeolocationPermissions.Callback pending;
        private String pendingOrigin;

        ApproximateLocationClient(Bridge bridge) {
            super(bridge);
            this.bridge = bridge;
            this.launcher = bridge.registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
                if (pending != null) pending.invoke(pendingOrigin, granted, false);
                pending = null;
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (PermissionHelper.hasPermissions(bridge.getContext(), new String[] { COARSE })) {
                callback.invoke(origin, true, false);
                return;
            }
            pending = callback;
            pendingOrigin = origin;
            launcher.launch(COARSE);
        }
    }
}

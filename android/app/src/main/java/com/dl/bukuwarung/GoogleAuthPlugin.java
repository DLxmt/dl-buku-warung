package com.dl.bukuwarung;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.PluginMethod;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Arrays;
import java.util.List;

/**
 * Login Google native ala WhatsApp: dialog pemilih akun Google di HP
 * (Google Identity Services AuthorizationClient), tanpa browser/redirect.
 * Memakai OAuth client Android yang terdaftar di Google Cloud Console
 * (package com.dl.bukuwarung + SHA-1 sertifikat penandatangan).
 */
@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {

    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pendingCall;

    @Override
    public void load() {
        launcher = bridge.registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::handleResolutionResult
        );
    }

    private List<Scope> requestedScopes() {
        return Arrays.asList(
            new Scope("https://www.googleapis.com/auth/drive.appdata"),
            new Scope("https://www.googleapis.com/auth/userinfo.email"),
            new Scope("openid")
        );
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Aktivitas aplikasi tidak tersedia.", "NO_ACTIVITY");
            return;
        }
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(requestedScopes())
            .build();
        AuthorizationClient client = Identity.getAuthorizationClient(activity);
        client.authorize(request)
            .addOnSuccessListener(result -> {
                if (result.hasResolution()) {
                    // Tampilkan dialog native pemilih akun / izin Google.
                    pendingCall = call;
                    try {
                        IntentSenderRequest senderRequest = new IntentSenderRequest.Builder(
                            result.getPendingIntent().getIntentSender()
                        ).build();
                        launcher.launch(senderRequest);
                    } catch (Exception e) {
                        pendingCall = null;
                        call.reject("Gagal membuka pemilih akun Google: " + e.getMessage(), "RESOLUTION_FAILED", e);
                    }
                } else {
                    resolveWithToken(call, result);
                }
            })
            .addOnFailureListener(e -> {
                String msg = e.getMessage() != null ? e.getMessage() : "Otorisasi Google gagal.";
                call.reject(msg, "AUTHORIZE_FAILED", e);
            });
    }

    private void handleResolutionResult(ActivityResult activityResult) {
        PluginCall call = pendingCall;
        pendingCall = null;
        if (call == null) return;
        if (activityResult.getResultCode() != Activity.RESULT_OK) {
            call.reject("Pemilihan akun Google dibatalkan.", "USER_CANCELLED");
            return;
        }
        Intent data = activityResult.getData();
        if (data == null) {
            call.reject("Google tidak mengembalikan hasil login.", "NO_RESULT");
            return;
        }
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(getActivity())
                .getAuthorizationResultFromIntent(data);
            resolveWithToken(call, result);
        } catch (ApiException e) {
            call.reject("Login Google gagal (kode " + e.getStatusCode() + "): " + e.getMessage(),
                "AUTHORIZE_FAILED", e);
        }
    }

    private void resolveWithToken(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null || token.isEmpty()) {
            call.reject("Google tidak mengembalikan access token.", "NO_TOKEN");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("accessToken", token);
        StringBuilder scopes = new StringBuilder();
        if (result.getGrantedScopes() != null) {
            for (Scope scope : result.getGrantedScopes()) {
                if (scopes.length() > 0) scopes.append(' ');
                scopes.append(scope.getScopeUri());
            }
        }
        ret.put("grantedScopes", scopes.toString());
        call.resolve(ret);
    }
}

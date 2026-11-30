package de.copyshop.produktrechner;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Speichert Text (z. B. die exportierte Preisliste) als Datei.
 * Öffnet den System-Dialog „Speichern unter“ (Storage Access Framework): der Nutzer wählt
 * Ordner und Namen (Downloads, Google Drive, …). Keine Speicher-Berechtigung nötig.
 *
 * JS: Capacitor.nativePromise("DateiExport", "speichern", { dateiname, inhalt, mimeTyp })
 *     → { gespeichert: true | false }  (false = Dialog abgebrochen)
 */
@CapacitorPlugin(name = "DateiExport")
public class DateiExportPlugin extends Plugin {

    @PluginMethod
    public void speichern(PluginCall call) {
        String inhalt = call.getString("inhalt");
        if (inhalt == null) {
            call.reject("Kein Inhalt zum Speichern.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mimeTyp", "application/json"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("dateiname", "preisliste.json"));
        startActivityForResult(call, intent, "dateiGewaehlt");
    }

    @ActivityCallback
    private void dateiGewaehlt(PluginCall call, ActivityResult ergebnis) {
        if (call == null) return;

        Intent daten = ergebnis.getData();
        Uri ziel = daten != null ? daten.getData() : null;
        if (ergebnis.getResultCode() != Activity.RESULT_OK || ziel == null) {
            JSObject antwort = new JSObject();
            antwort.put("gespeichert", false);
            call.resolve(antwort);
            return;
        }

        // "wt" = schreiben und vorhandenen Inhalt ersetzen
        try (OutputStream aus = getContext().getContentResolver().openOutputStream(ziel, "wt")) {
            if (aus == null) throw new IllegalStateException("Datei lässt sich nicht öffnen.");
            String inhalt = call.getString("inhalt");
            aus.write((inhalt != null ? inhalt : "").getBytes(StandardCharsets.UTF_8));
            JSObject antwort = new JSObject();
            antwort.put("gespeichert", true);
            antwort.put("uri", ziel.toString());
            call.resolve(antwort);
        } catch (Exception e) {
            call.reject("Speichern fehlgeschlagen: " + e.getMessage(), e);
        }
    }
}

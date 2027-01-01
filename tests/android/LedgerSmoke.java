package app.ledgerprivate.tests;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.List;


/** Release instrumentation. The shell runner confines writes to a dedicated emulator. */
public final class LedgerSmoke extends Instrumentation {
    private static final String PACKAGE = "app.ledgerprivate.mobile";
    private final List<AccessibilityNodeInfo> nodes = new ArrayList<>();

    private boolean reopen;
    private boolean reports;
    private boolean hasFile(java.io.File folder, String extension, String header) throws Exception {
        java.io.File[] files = folder.listFiles();
        if (files == null) return false;
        for (java.io.File f : files) {
            if (f.isDirectory() && hasFile(f,extension,header)) return true;
            if (!f.getName().endsWith(extension) || f.length() < 300) continue;
            try(java.io.FileInputStream in=new java.io.FileInputStream(f)) {
                byte[] bytes = new byte[header.length()];
                if (in.read(bytes) == bytes.length && new String(bytes, "US-ASCII").equals(header)) return true;
            }
        }
        return false;
    }
    private void export(String label, String extension, String signature) throws Exception {
        // Intercept the share intent on this synthetic ledger. No recipient is contacted.
        ActivityMonitor monitor = addMonitor(new android.content.IntentFilter(Intent.ACTION_CHOOSER),
                new ActivityResult(Activity.RESULT_CANCELED, null),true);
        tap(label);
        for(int i=0;i<80 && monitor.getHits()==0;i++) SystemClock.sleep(150);
        removeMonitor(monitor);
        if(!hasFile(getTargetContext().getCacheDir(),extension,signature))
            throw new AssertionError("Missing or invalid "+extension+" file");
        if(monitor.getHits()==0) throw new AssertionError("No share intent for "+extension);
        SystemClock.sleep(350);
    }


    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        reports = "reports".equals(arguments.getString("stage"));
        reopen = "reopen".equals(arguments.getString("stage"));
        start();
    }

    private void walk(AccessibilityNodeInfo node) {
        if (node == null) return;
        nodes.add(node);
        for (int i = 0; i < node.getChildCount(); i++) walk(node.getChild(i));
    }

    private void refresh() {
        nodes.clear();
        AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
        if (root != null && PACKAGE.contentEquals(root.getPackageName())) walk(root);
    }

    private String label(AccessibilityNodeInfo node) {
        return (node.getText() == null ? "" : node.getText().toString()) + " " +
          (node.getContentDescription() == null ? "" : node.getContentDescription().toString());
    }

    private AccessibilityNodeInfo find(String term) {
        for (int retry = 0; retry < 40; retry++) {
            refresh();
            for (AccessibilityNodeInfo n : nodes)
                if (label(n).trim().equalsIgnoreCase(term) && n.isClickable()) return n;
            for (AccessibilityNodeInfo n : nodes)
                if (label(n).trim().equalsIgnoreCase(term)) return n;
            for (AccessibilityNodeInfo n : nodes)
                if (label(n).contains(term)) return n;
            SystemClock.sleep(220);
        }
        StringBuilder visible = new StringBuilder();
        for (AccessibilityNodeInfo n : nodes) {
            String value = label(n).trim();
            if (!value.isEmpty()) visible.append(" / ").append(value);
        }
        throw new AssertionError("Missing " + term + " in " + visible);
    }

    private void tap(String term) {
        AccessibilityNodeInfo n = find(term);
        while (n != null && !n.isClickable()) n = n.getParent();
        if (n == null || !n.performAction(AccessibilityNodeInfo.ACTION_CLICK))
            throw new AssertionError("Cannot activate " + term);
        SystemClock.sleep(700);
    }

    private void fill(int position, String value) {
        refresh();
        for (AccessibilityNodeInfo n : nodes) {
            if (!n.isEditable() || position-- > 0) continue;
            Bundle args = new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value);
            if (!n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args))
                throw new AssertionError("Text input unavailable");
            SystemClock.sleep(300);
            return;
        }
        throw new AssertionError("Missing input");
    }

    private void fillLabel(String placeholder, String value) {
        refresh();
        int index = 0;
        for (AccessibilityNodeInfo n : nodes) {
            if (!n.isEditable()) continue;
            if (label(n).contains(placeholder)) {
                fill(index, value);
                return;
            }
            index++;
        }
        throw new AssertionError("Missing input " + placeholder);
    }

    private void scroll() {
        refresh();
        for (AccessibilityNodeInfo n : nodes)
            if (n.isScrollable() && n.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)) {
                SystemClock.sleep(500);
                return;
            }
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Intent launch = getTargetContext().getPackageManager().getLaunchIntentForPackage(PACKAGE);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            startActivitySync(launch);
            find("Total funds held");
            if (reports) {
                find("1,120.70");
                tap("Send");
                scroll();
                tap("Enter a name");
                tap("Sam");
                find("Example Bank");
                find("001234567");
                tap("Back");
                tap("Loans");
                tap("New loan");
                tap("Choose lender");
                tap("Alex");
                tap("Choose borrower");
                tap("Sam");
                fillLabel("0.00", "500");
                tap("Pooled · No location selected");
                tap("Cash · 620.70 ETB");
                scroll();
                tap("Record loan");
                tap("Confirm");
                tap("Alex → Sam");
                find("Loan issued in Cash");
                tap("Record repayment");
                find("500.00 ETB");
                tap("Cash");
                tap("Savings •• 1234 · 150.00 ETB");
                fillLabel("0.00", "125.25");
                scroll();
                tap("Record repayment");
                tap("Confirm");
                find("374.75");
                tap("Record repayment");
                tap("Use remaining amount");
                scroll();
                tap("Record repayment");
                tap("Confirm");
                find("Paid");
                find("0.00 ETB");
                tap("Back");
                tap("Back");
                find("1,120.70");
                find("970.70");
                find("150.00");
                tap("Alex");
                find("Current ownership");
                tap("Holdings by account");
                find("970.70");
                find("495.45");
                find("475.25");
                find("0.00");
                tap("Savings");
                scroll();
                tap("Manage allocation");
                find("Savings");
                tap("Alex");
                tap("Sam");
                fillLabel("Enter 0 to release", "24.75");
                tap("Update allocation");
                find("475.25");
                tap("Back");
                tap("Open storage account");
                tap("Holdings by owner");
                find("500.00");
                find("475.25");
                find("24.75");
                tap("Back");
                tap("Back");
                tap("Back");
                find("Current ownership");
                export("Share Excel", ".xlsx", "PK");
                export("Share PDF", ".pdf", "%PDF");
                tap("Back");
                tap("Settings");
                tap("App lock");
                fill(0, "295802");
                fill(1, "295802");
                tap("Enable PIN");
                find("Unlock Ledger");
                fill(0, "295802");
                tap("Unlock");
                find("PIN enabled");
                fill(0, "295802");
                scroll();
                tap("Disable lock");
                find("Protect this device");
                result.putString("stream","LEDGER_REPORTS_PIN_PASS\n");
                finish(Activity.RESULT_OK, result);
                return;
            }
            if (reopen) {
                find("1,000.20");
                find("850.20");
                tap("Banks & Wallets");
                find("500.20");
                find("500.00");
                tap("Back");
                tap("Settings");
                scroll();
                tap("Import records");
                find("Paste one amount");
                fill(0, "+125.50 Service 2026-01-12");
                tap("Preview text");
                find("Row 1");
                scroll();
                tap("Confirm rows");
                tap("Commit import");
                tap("Dashboard");
                find("1,125.70");
                tap("Transactions");
                scroll();
                tap("125.50");
                tap("Edit transaction");
                fill(0,"120.50");
                scroll();
                scroll();
                find("Why are you editing");
                refresh();
                int count = 0;
                for (AccessibilityNodeInfo n : nodes) if (n.isEditable()) count++;
                fill(count-1,"Corrected test amount");
                tap("Reverse & save replacement");
                find("Replaced by");
                tap("Back");
                tap("Dashboard");
                find("1,120.70");
                result.putString("stream","LEDGER_REOPEN_PASS\n");
                finish(Activity.RESULT_OK, result);
                return;
            }
            String account = "Alex";
            tap("Accounts");
            tap("Create account");
            find("Owner name");
            fill(0, account);
            scroll();
            tap("Create account");
            find(account);
            tap("Dashboard");
            tap("Receive");
            find("New transaction");
            fill(0, "1200.25");
            scroll();
            tap("Save transaction");
            find("1,200.25");
            tap("Send");
            find("New transaction");
            fill(0, "200.05");
            scroll();
            fillLabel("Name or organization", "Sam");
            fillLabel("Bank or wallet name", "Example Bank");
            fillLabel("Account number or IBAN", "001234567");
            tap("Save transaction");
            find("1,000.20");
            scroll();
            tap("-200.05");
            find("Example Bank");
            find("•••• 4567");
            tap("Show account");
            find("001234567");
            tap("Back");
            tap("Transactions");
            tap("Dashboard");
            tap("Reconcile");
            find("Book minus owned");
            find("1,000.20");
            scroll();
            tap("Verify");
            find("Actual available");
            fill(0, "999");
            find("-1.20");
            tap("Save check only");
            find("-1.20");
            find("1,000.20");
            tap("Back");
            tap("Accounts");
            tap("Create account");
            find("Owner name");
            fill(0, "Sam");
            scroll();
            tap("Create account");
            find("Sam");
            tap("Banks & Wallets");
            tap("Create account");
            find("Institution");
            fill(0, "Savings");
            fill(1, "CBE");
            fill(2, "1234");
            scroll();
            tap("Create account");
            find("Savings");
            tap("Back");
            tap("Dashboard");
            tap("Transfer");
            tap("Bank transfer");
            fill(0, "500");
            tap("Choose");
            tap("Savings");
            tap("Pooled · No owner selected");
            tap("Alex · 1,000.20 ETB");
            find("Available here");
            scroll();
            tap("Save transaction");
            find("1,000.20");
            tap("Transfer");
            fill(0, "150");
            tap("Choose");
            tap("Sam");
            tap("Pooled · No location selected");
            tap("Savings •• 1234 · 500.00 ETB");
            find("Available here");
            scroll();
            tap("Save transaction");
            find("850.20");
            find("1,000.20");
            tap("Send");
            fill(0, "100");
            tap("Split across accounts");
            tap("Choose");
            tap("Savings");
            fill(1, "35");
            find("65.00");
            scroll();
            tap("Details, fees");
            scroll();
            fillLabel("0.00", "1.25");
            scroll();
            tap("Save transaction");
            find("898.95");
            find("748.95");
            tap("Banks & Wallets");
            find("433.95");
            find("465.00");
            tap("Back");
            scroll();
            tap("-101.25");
            find("Ownership");
            find("Storage");
            scroll();
            tap("Reverse entry");
            scroll();
            fill(0,"Cancelled payment");
            tap("Confirm reversal");
            find("Reversed by");
            tap("Back");
            find("1,000.20");
            result.putString("stream", "LEDGER_DEVICE_PASS\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable e) {
            result.putString("stream", "LEDGER_DEVICE_FAILURE " + e.toString() + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }
}

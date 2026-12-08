import ReturnInvoiceScreen from "@/screens/ReturnInvoiceScreen";
import ScreenGate from "@/components/ScreenGate";

export default function Page() {
  return (
    <ScreenGate>
      <ReturnInvoiceScreen />
    </ScreenGate>
  );
}

import { useEffect, useState } from "react";

type InventoryRecord = {
  id: string;
  quantity: number;
  warehouse?: {
    name?: string;
  };
  batch?: {
    batchNumber?: string;
    medicine?: {
      name?: string;
      strength?: string;
      dosageForm?: string;
    };
  };
};

function InventoryTable() {
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const loadInventory = async () => {
      try {
        setLoading(true);
        setError("");

        const token =
          localStorage.getItem("token") ||
          sessionStorage.getItem("token");

        if (!token) {
          throw new Error("Please log in to view inventory.");
        }

        const response = await fetch("http://localhost:5000/api/inventory", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: controller.signal,
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load inventory.");
        }

        setInventory(Array.isArray(result.data) ? result.data : []);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;

        setError(
          err instanceof Error ? err.message : "Unable to load inventory."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void loadInventory();

    return () => controller.abort();
  }, []);

  return (
    <section
      style={{
        backgroundColor: "white",
        padding: "20px",
        borderRadius: "10px",
        marginTop: "30px",
        overflowX: "auto",
      }}
    >
      <h2>Inventory Overview</h2>

      {loading ? (
        <p>Loading inventory...</p>
      ) : error ? (
        <p role="alert" style={{ color: "red" }}>{error}</p>
      ) : inventory.length === 0 ? (
        <p>No inventory records found for your company.</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th align="left">Medicine</th>
              <th align="left">Strength</th>
              <th align="left">Batch</th>
              <th align="left">Warehouse</th>
              <th align="right">Stock</th>
              <th align="left">Status</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((item) => {
              const medicineName = item.batch?.medicine?.name || "Medicine";
              const status = item.quantity > 0 ? "In Stock" : "Out of Stock";

              return (
                <tr key={item.id}>
                  <td>{medicineName}</td>
                  <td>{item.batch?.medicine?.strength || "—"}</td>
                  <td>{item.batch?.batchNumber || "—"}</td>
                  <td>{item.warehouse?.name || "—"}</td>
                  <td align="right">{item.quantity}</td>
                  <td
                    style={{
                      color: item.quantity > 0 ? "green" : "red",
                      fontWeight: 600,
                    }}
                  >
                    {status}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default InventoryTable;

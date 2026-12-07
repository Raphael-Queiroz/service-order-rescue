import OrderDetail from "./order-detail";

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[number]">) {
  const [{ number }, query] = await Promise.all([params, searchParams]);
  return <OrderDetail key={number} number={number} showReport={query.report === "html"} />;
}

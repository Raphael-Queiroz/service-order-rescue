import OrderDetail from "./order-detail";

export default async function OrderPage({ params }: PageProps<"/orders/[number]">) {
  const { number } = await params;
  return <OrderDetail key={number} number={number} />;
}

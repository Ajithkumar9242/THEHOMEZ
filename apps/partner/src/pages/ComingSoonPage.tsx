import { Button, Card, Empty, Space, Tag, Typography } from 'antd';
import { FiArrowLeft, FiClock } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

export interface ComingSoonPageProps {
  title: string;
  description: string;
  contractStatus: string;
}

export function ComingSoonPage({ title, description, contractStatus }: ComingSoonPageProps) {
  const navigate = useNavigate();

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        <Tag icon={<FiClock size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />} color="default">
          Coming soon
        </Tag>
      </div>

      <Card className="partner-card" styles={{ body: { padding: '40px 24px' } }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <Space direction="vertical" size={8} align="center" style={{ maxWidth: 460 }}>
              <Typography.Text strong style={{ fontSize: 15 }}>
                {title} is scheduled for an upcoming phase
              </Typography.Text>
              <Typography.Text type="secondary">{description}</Typography.Text>
              <Tag color="blue" style={{ marginTop: 4 }}>
                {contractStatus}
              </Tag>
            </Space>
          }
        >
          <Button
            type="default"
            icon={<FiArrowLeft size={14} aria-hidden="true" />}
            onClick={() => navigate('/')}
          >
            Back to Dashboard
          </Button>
        </Empty>
      </Card>
    </Space>
  );
}

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import TenantSiteNavbar from '../layout/TenantSiteNavbar';
import WardPicker from './WardPicker';
import { resolveQuickCategoryTabs } from '../../utils/quickCategories';
import { getRoleBasePath, isRoomSeeker } from '../../utils/rolePaths';

// The header of the search page and of a listing: area button, account links, categories.
// Each page says what choosing a category or a ward does there.
const SearchHeader = ({ primaryColor, categories, activeCategory, onCategory, ward, onWard }) => {
    const navigate = useNavigate();
    const { user } = useSelector(state => state.auth);
    const tabs = useMemo(() => [
        ...resolveQuickCategoryTabs(categories),
        ...(isRoomSeeker(user) ? [{ id: 'roommates', name: 'Tìm bạn cùng phòng' }] : []),
    ], [categories, user]);

    return (
        <TenantSiteNavbar primaryColor={primaryColor} areaPicker={<WardPicker value={ward} onChange={onWard} />}>
            <div className="border-t border-[#e2e8f0] bg-white">
                <div className="mx-auto flex max-w-[1280px] items-center gap-2.5 overflow-x-auto scroll-smooth px-4 py-3 no-scrollbar md:px-8">
                    {tabs.map(tab => {
                        const isActive = activeCategory === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => (tab.id === 'roommates'
                                    ? navigate(`${getRoleBasePath(user?.role)}/roommates`)
                                    : onCategory(tab.id))}
                                className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-[13px] transition-colors ${
                                    isActive
                                        ? 'border-[var(--tenant-navbar-primary)] bg-[var(--tenant-navbar-primary)] font-bold text-white shadow-sm'
                                        : 'border-[#e2e8f0] font-semibold text-[#515d81] hover:border-[var(--tenant-navbar-primary)] hover:text-[var(--tenant-navbar-primary)]'
                                }`}
                            >
                                {tab.name}
                            </button>
                        );
                    })}
                </div>
            </div>
        </TenantSiteNavbar>
    );
};

export default SearchHeader;
